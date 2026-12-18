import { createServerFn } from "@tanstack/react-start";
import {
	getRequestHeaders,
	setResponseHeader,
} from "@tanstack/react-start/server";
import { z } from "zod";
import { readAnonDeviceId } from "@/lib/anon-session.server";
import { avatarColorSchema } from "@/lib/avatar-color";
import { getInitialPuzzleFrame } from "@/lib/initial-puzzle-frame.server";
import { getMiniProgress } from "@/lib/mini.server";
import { getTodayDateKey, isPlayableDateKey } from "@/lib/puzzle-dates";
import {
	anonymousImportPayloadSchema,
	puzzleClientEventsSchema,
} from "@/lib/puzzle-event-schemas";
import { decodeCrosswordReveals } from "@/lib/puzzle-frame";
import {
	getCompatibleProgress,
	getPuzzlePlayStatus,
} from "@/lib/puzzle-progress";
import {
	checkDailyPuzzleExists,
	getAuthSession,
	getDailyPuzzlePublicData,
	getHistoryEntriesPageForUser,
	getHistoryPageDataForUser,
	getSessionUserData,
	getUserPuzzleProgressData,
	getWordCluesData,
	importAnonymousProgressForUser,
	readDailyPuzzleRow,
	syncPuzzleEventsForUser,
	triggerDailyPuzzleGeneration,
	updateUserProfileData,
} from "@/lib/puzzle-service.server";
import { HISTORY_PAGE_SIZE, type HistoryEntriesPage } from "@/lib/puzzle-types";
import { getQuadratProgress } from "@/lib/quadrat.server";
import { quadratPuzzleId } from "@/lib/quadrat-local";
import { consumeRateLimit, getClientAddress } from "@/lib/rate-limit.server";
import { getSyllableProgress } from "@/lib/syllable.server";
import type { WordCluesResult } from "@/lib/word-clues";

// Every date key that reaches a server function comes from the client, so it is
// validated at the boundary: well-formed, a real calendar date, and never in the
// future. Without this a caller could name tomorrow and pull an unplayed board
// (answer capsules included) before rollover. Generation itself is guarded
// separately in triggerDailyPuzzleGeneration.
const dateKeyInput = z
	.object({
		dateKey: z
			.string()
			.refine(isPlayableDateKey, {
				error: "dateKey must be a past or current date (YYYY-MM-DD)",
			})
			.optional(),
	})
	.optional();

export const getDailyPuzzlePublic = createServerFn({ method: "GET" })
	.validator(dateKeyInput)
	.handler(async ({ data }) => {
		return getDailyPuzzlePublicData(data?.dateKey);
	});

async function loadDailyGame(dateKey: string) {
	setResponseHeader("Cache-Control", "private, no-store");
	const dailyData = await getDailyPuzzlePublicData(dateKey);
	const { puzzle, sessionUser } = dailyData;
	const progress = sessionUser
		? getCompatibleProgress(
				await getUserPuzzleProgressData(puzzle.id, sessionUser.id),
				puzzle,
			)
		: null;
	const [initialFrame, initialClues] = await Promise.all([
		getInitialPuzzleFrame({
			puzzle,
			progress,
			userId: sessionUser?.id ?? null,
			decode: decodeCrosswordReveals,
		}),
		progress && sessionUser
			? getWordCluesData({
					puzzleId: puzzle.id,
					userId: sessionUser.id,
					wordIds: [...progress.clueWordIds, ...progress.guessedWordIds],
				})
			: {},
	]);
	return { ...dailyData, progress, initialFrame, initialClues };
}

export const getDailyPuzzlePageData = createServerFn({ method: "POST" })
	.validator(dateKeyInput)
	.handler(async ({ data }) => {
		const dateKey = data?.dateKey ?? getTodayDateKey();
		const puzzleExists = await checkDailyPuzzleExists(dateKey);

		if (!puzzleExists) {
			triggerDailyPuzzleGeneration(dateKey);
			return { status: "generating" as const };
		}

		return {
			status: "ready" as const,
			...(await loadDailyGame(dateKey)),
		};
	});

export const pollDailyPuzzleReady = createServerFn({ method: "GET" }).handler(
	async () => {
		const dateKey = getTodayDateKey();
		const puzzleExists = await checkDailyPuzzleExists(dateKey);

		if (!puzzleExists) {
			triggerDailyPuzzleGeneration(dateKey);
			return null;
		}

		return loadDailyGame(dateKey);
	},
);

export const getSessionUser = createServerFn({ method: "POST" }).handler(
	async () => getSessionUserData(),
);

export const getUserPuzzleProgress = createServerFn({ method: "POST" })
	.validator(
		z.object({
			puzzleId: z.string(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await getAuthSession();
		if (!session) {
			return null;
		}

		return getUserPuzzleProgressData(data.puzzleId, session.user.id);
	});

export const getDailyGameStatuses = createServerFn({ method: "POST" })
	.validator(z.object({ dateKey: z.string().refine(isPlayableDateKey) }))
	.handler(async ({ data: { dateKey } }) => {
		const session = await getAuthSession();
		if (!session) return null;

		const userId = session.user.id;
		const [regular, quadrat, mini, syllables] = await Promise.all([
			readDailyPuzzleRow(dateKey).then((puzzle) =>
				puzzle ? getUserPuzzleProgressData(puzzle.id, userId) : null,
			),
			getQuadratProgress(userId, quadratPuzzleId(dateKey)),
			getMiniProgress(userId, `mini:${dateKey}`),
			getSyllableProgress(userId, `syllable:${dateKey}`),
		]);
		return {
			userId,
			statuses: {
				regular: getPuzzlePlayStatus(regular),
				quadrat: getPuzzlePlayStatus(quadrat),
				mini: getPuzzlePlayStatus(mini),
				syllables: getPuzzlePlayStatus(syllables),
			},
		};
	});

export const syncUserPuzzleEvents = createServerFn({ method: "POST" })
	.validator(
		z.object({
			puzzleId: z.string().min(1).max(64),
			deviceId: z.string().min(1).max(128),
			events: puzzleClientEventsSchema,
		}),
	)
	.handler(async ({ data }) => {
		const session = await getAuthSession();
		if (!session) {
			throw new Error("Unauthorized");
		}

		return syncPuzzleEventsForUser({
			puzzleId: data.puzzleId,
			userId: session.user.id,
			deviceId: data.deviceId,
			events: data.events,
		});
	});

export const getWordClues = createServerFn({ method: "POST" })
	.validator(
		z.object({
			puzzleId: z.string().min(1).max(64),
			wordIds: z.array(z.number().int().min(0).max(10_000)).max(20),
		}),
	)
	.handler(async ({ data }): Promise<WordCluesResult> => {
		const request = new Request("http://localhost", {
			headers: new Headers(getRequestHeaders()),
		});
		const clientAddress = getClientAddress(request);
		const session = await getAuthSession();
		const anonDeviceId = readAnonDeviceId(request);

		const rateLimits = await Promise.all([
			consumeRateLimit({
				key: `clues:ip:${clientAddress}`,
				limit: session ? 120 : 40,
				windowSeconds: 60 * 60,
			}),
			session
				? consumeRateLimit({
						key: `clues:user:${session.user.id}`,
						limit: 60,
						windowSeconds: 60 * 60,
					})
				: anonDeviceId
					? consumeRateLimit({
							key: `clues:anon:${anonDeviceId}`,
							limit: 30,
							windowSeconds: 60 * 60,
						})
					: null,
		]);
		const retryAfterSeconds = Math.max(
			0,
			...rateLimits.map((limit) =>
				limit != null && !limit.allowed ? limit.retryAfterSeconds : 0,
			),
		);
		if (retryAfterSeconds > 0) {
			return { kind: "rate_limited", retryAfterSeconds };
		}

		const clues = await getWordCluesData({
			puzzleId: data.puzzleId,
			wordIds: data.wordIds,
			userId: session?.user.id ?? null,
		});
		return { kind: "ok", clues };
	});

export const getHistoryPageData = createServerFn({ method: "POST" })
	.validator(dateKeyInput)
	.handler(async ({ data }) => {
		const session = await getAuthSession();
		return getHistoryPageDataForUser(session?.user.id, data?.dateKey);
	});

export const getMoreHistoryEntries = createServerFn({ method: "POST" })
	.validator(
		z.object({
			offset: z.number().int().nonnegative(),
		}),
	)
	.handler(async ({ data }): Promise<HistoryEntriesPage> => {
		const session = await getAuthSession();
		if (!session) {
			return { entries: [], hasMore: false };
		}

		return getHistoryEntriesPageForUser(session.user.id, {
			offset: data.offset,
			limit: HISTORY_PAGE_SIZE,
		});
	});

export const importAnonymousProgress = createServerFn({ method: "POST" })
	.validator(
		z.object({
			deviceId: z.string().min(1).max(128),
			payload: anonymousImportPayloadSchema,
		}),
	)
	.handler(async ({ data }) => {
		const session = await getAuthSession();
		// The client imports as soon as it sees an account, and the session can
		// end before the request lands (signed out in another tab). Nothing was
		// imported, so the client leaves the data unmarked for the next sign-in.
		if (!session) {
			return null;
		}

		return importAnonymousProgressForUser({
			userId: session.user.id,
			// Leaderboard entries are keyed by the identity the server minted
			// for this browser, not by the id the client sends, so the merge
			// reads it from the signed cookie.
			anonDeviceId: readAnonDeviceId(
				new Request("http://localhost", {
					headers: new Headers(getRequestHeaders()),
				}),
			),
			payload: data.payload,
		});
	});

export const updateUserProfile = createServerFn({ method: "POST" })
	.validator(
		z.object({
			displayName: z.string().optional(),
			avatarColor: avatarColorSchema.nullable().optional(),
			useGoogleAvatar: z.boolean().optional(),
		}),
	)
	.handler(async ({ data }) => {
		const session = await getAuthSession();
		if (!session) {
			throw new Error("Unauthorized");
		}

		return updateUserProfileData({
			userId: session.user.id,
			displayName: data.displayName,
			avatarColor: data.avatarColor,
			useGoogleAvatar: data.useGoogleAvatar,
		});
	});
