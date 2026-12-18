import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isAdmin } from "@/lib/admin-access.server";
import {
	readAnonDeviceId,
	resolveAnonSession,
	withAnonCookie,
} from "@/lib/anon-session.server";
import { auth } from "@/lib/auth";
import { avatarColorSchema } from "@/lib/avatar-color";
import { getClueInbox } from "@/lib/clue-request.server";
import { recordDisplayNameChange } from "@/lib/display-name-history.server";
import {
	anonParticipantId,
	boundAnonProgress,
	findLeaderboardEntry,
	getLeaderboard,
	getLeaderboardViewer,
	LEADERBOARD_REFRESH_MESSAGE,
	leaderboardChannel,
	recordProgress,
	refreshLeaderboards,
	updateLeaderboardProfile,
	userParticipantId,
} from "@/lib/leaderboard.server";
import { moderateLeaderboardParticipant } from "@/lib/leaderboard-moderation.server";
import { LEADERBOARD_REFRESH_PARAM } from "@/lib/leaderboard-types";
import { isPlayableDateKey } from "@/lib/puzzle-dates";
import { getDailyPuzzleWordCount } from "@/lib/puzzle-generation.server";
import {
	consumeRateLimit,
	getClientAddress,
	tooManyRequests,
} from "@/lib/rate-limit.server";
import { isRedisConfigured } from "@/lib/redis.server";
import { createRedisSseStream } from "@/lib/redis-sse.server";
import {
	DISPLAY_NAME_MAX_LENGTH,
	normalizeDisplayNameInput,
} from "@/lib/user-profile";

export const Route = createFileRoute("/api/leaderboard/$")({
	server: {
		handlers: {
			GET: ({ request }) => handleGet(request),
			POST: ({ request }) => handlePost(request),
		},
	},
});

type ParsedPath =
	| { kind: "snapshot"; dateKey: string }
	| { kind: "view"; dateKey: string }
	| { kind: "moderation"; dateKey: string }
	| { kind: "stream"; dateKey: string }
	| { kind: "anon"; dateKey: string }
	| { kind: "anonProfile"; dateKey: string }
	| { kind: "unknown" };

function parsePath(pathname: string): ParsedPath {
	const segments = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
	const prefixIndex = segments.indexOf("leaderboard");
	if (prefixIndex === -1) {
		return { kind: "unknown" };
	}
	const rest = segments.slice(prefixIndex + 1);
	const dateKey = rest[0];
	if (!dateKey) {
		return { kind: "unknown" };
	}
	if (rest.length === 1) {
		return { kind: "snapshot", dateKey };
	}
	if (rest.length === 2 && rest[1] === "stream") {
		return { kind: "stream", dateKey };
	}
	if (rest.length === 2 && rest[1] === "view") {
		return { kind: "view", dateKey };
	}
	if (rest.length === 2 && rest[1] === "moderation") {
		return { kind: "moderation", dateKey };
	}
	if (rest.length === 2 && rest[1] === "anon") {
		return { kind: "anon", dateKey };
	}
	if (rest.length === 3 && rest[1] === "anon" && rest[2] === "profile") {
		return { kind: "anonProfile", dateKey };
	}
	return { kind: "unknown" };
}

function isValidDateKey(dateKey: string): boolean {
	return isPlayableDateKey(dateKey);
}

async function handleGet(request: Request) {
	const url = new URL(request.url);
	const parsed = parsePath(url.pathname);
	if (parsed.kind === "unknown" || !isValidDateKey(parsed.dateKey)) {
		return new Response("Not Found", { status: 404 });
	}
	if (parsed.kind === "snapshot") {
		const snapshot = await getLeaderboard(parsed.dateKey);
		return Response.json(snapshot, {
			headers: { "Cache-Control": "no-store" },
		});
	}
	if (parsed.kind === "stream") {
		return openSseStream(
			parsed.dateKey,
			url.searchParams.get(LEADERBOARD_REFRESH_PARAM) === "1",
		);
	}
	if (parsed.kind === "view") {
		const session = await auth.api.getSession({ headers: request.headers });
		const deviceId = readAnonDeviceId(request);
		const participantId = session
			? userParticipantId(session.user.id)
			: deviceId
				? anonParticipantId(deviceId)
				: null;
		return Response.json(
			await getLeaderboardViewer({
				dateKey: parsed.dateKey,
				participantId,
				isModerator:
					url.searchParams.get("manage") === "1" && isAdmin(session?.user),
			}),
			{ headers: { "Cache-Control": "private, no-store" } },
		);
	}
	return new Response("Method Not Allowed", { status: 405 });
}

// No deviceId: the participant is whoever holds the signed guest cookie, not
// whoever names an id in the body.
const anonSchema = z.object({
	avatarColor: avatarColorSchema.nullable().optional(),
	name: z.string().min(1).max(48),
	wordsFound: z.number().int().min(0).max(200),
	// Free clues only; friend clues are counted from the guest's inbox below.
	clueCount: z.number().int().min(0).max(500).optional(),
	tryCount: z.number().int().min(0).max(100000).optional(),
	completedAt: z.string().datetime().nullable().optional(),
	previousWordsFound: z.number().int().min(0).max(200).optional(),
	previousCompletedAt: z.string().datetime().nullable().optional(),
});

const anonProfileSchema = z.object({
	avatarColor: avatarColorSchema.nullable().optional(),
	name: z.string().min(1).max(DISPLAY_NAME_MAX_LENGTH),
	// Generated guest names can contain the Catalan middle dot.
	previousName: z
		.string()
		.min(1)
		.max(DISPLAY_NAME_MAX_LENGTH)
		.regex(/^[\p{L}\p{M}\p{N} '.·-]+$/u)
		.optional(),
});

function normalizeAnonLeaderboardName(name: string): string | null {
	return normalizeDisplayNameInput(name);
}

async function handlePost(request: Request) {
	const url = new URL(request.url);
	const parsed = parsePath(url.pathname);
	if (parsed.kind === "moderation" && isValidDateKey(parsed.dateKey)) {
		return handleModerationPost(request, parsed.dateKey);
	}
	if (parsed.kind === "anonProfile" && isValidDateKey(parsed.dateKey)) {
		return handleAnonProfilePost(request, parsed.dateKey);
	}
	if (parsed.kind !== "anon" || !isValidDateKey(parsed.dateKey)) {
		return new Response("Not Found", { status: 404 });
	}

	const session = resolveAnonSession(request);
	const participantId = anonParticipantId(session.deviceId);

	// Two buckets: one per guest, and one per address so discarding the cookie
	// to get a fresh identity doesn't reset the budget. A player reports after
	// every guess, so the per-guest limit sits well above real play.
	const limits = await Promise.all([
		consumeRateLimit({
			key: `lb:anon:${participantId}`,
			limit: 120,
			windowSeconds: 60,
		}),
		consumeRateLimit({
			key: `lb:anon:ip:${getClientAddress(request)}`,
			limit: 600,
			windowSeconds: 60,
		}),
	]);
	const exceeded = limits.find((limit) => !limit.allowed);
	if (exceeded) {
		return tooManyRequests(exceeded);
	}

	let raw: unknown;
	try {
		raw = await request.json();
	} catch {
		return new Response("Invalid body", { status: 400 });
	}
	const result = anonSchema.safeParse(raw);
	if (!result.success) {
		return new Response("Invalid body", { status: 400 });
	}
	const payload = result.data;
	const normalizedName = normalizeAnonLeaderboardName(payload.name);
	if (!normalizedName) {
		return new Response("Invalid body", { status: 400 });
	}
	// Guests play entirely in the browser, so their counts are a claim. The day's
	// real size bounds it: no one can report more words than the board holds.
	const totalWords = await getDailyPuzzleWordCount(parsed.dateKey);
	if (totalWords == null) {
		return new Response("Not Found", { status: 404 });
	}
	const { wordsFound, tryCount, completedAt } = boundAnonProgress(
		{
			wordsFound: payload.wordsFound,
			tryCount: payload.tryCount ?? 0,
			completedAt: payload.completedAt ?? null,
		},
		totalWords,
	);
	// Same total as signed-in players (publishLeaderboardForUser): one clue per
	// word a friend answered. Guest clue requests use this participant id too.
	const friendClues = (await getClueInbox(participantId, parsed.dateKey))
		.length;
	await recordProgress({
		dateKey: parsed.dateKey,
		participantId,
		kind: "anon",
		name: normalizedName,
		avatarColor: payload.avatarColor,
		image: null,
		wordsFound,
		totalWords,
		clueCount: (payload.clueCount ?? 0) + friendClues,
		tryCount,
		completedAt,
		previousWordsFound: payload.previousWordsFound,
		previousCompletedAt: payload.previousCompletedAt ?? null,
	});
	// The id is public (it labels the guest's row on every viewer's board);
	// only the cookie's signature proves ownership of it. Returning it lets
	// the client highlight its own row without ever holding the credential.
	return withAnonCookie(
		Response.json({ recorded: true, participantId }),
		session.setCookie,
	);
}

const participantIdSchema = z
	.string()
	.max(160)
	.regex(/^(user|anon):[\w-]+$/);
const moderationSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("mark"),
		participantId: participantIdSchema,
		confirmBan: z.boolean(),
	}),
	z.object({ kind: z.literal("undo"), participantId: participantIdSchema }),
	z.object({ kind: z.literal("unban"), participantId: participantIdSchema }),
]);

async function handleModerationPost(request: Request, dateKey: string) {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session || !isAdmin(session.user)) {
		return new Response("Forbidden", { status: 403 });
	}
	if (
		request.headers.get("content-type")?.split(";")[0] !== "application/json"
	) {
		return new Response("Unsupported Media Type", { status: 415 });
	}
	const input = moderationSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!input.success) {
		return new Response("Invalid body", { status: 400 });
	}
	const { data } = input;
	const result = await moderateLeaderboardParticipant(
		data.participantId,
		session.user.id,
		data.kind === "mark"
			? {
					kind: "mark",
					dateKey,
					confirmBan: data.confirmBan,
					readName: async () =>
						(await findLeaderboardEntry(dateKey, data.participantId))?.name ??
						null,
				}
			: data.kind === "undo"
				? { kind: "undo", dateKey }
				: { kind: "unban" },
	);
	if (result === "not-found") return new Response("Not Found", { status: 404 });
	if (result === "changed") await refreshLeaderboards([dateKey]);
	return Response.json(
		{ result },
		{ headers: { "Cache-Control": "private, no-store" } },
	);
}

async function handleAnonProfilePost(request: Request, dateKey: string) {
	const session = resolveAnonSession(request);
	const participantId = anonParticipantId(session.deviceId);

	const limits = await Promise.all([
		consumeRateLimit({
			key: `lb:anon-profile:${participantId}`,
			limit: 20,
			windowSeconds: 60,
		}),
		consumeRateLimit({
			key: `lb:anon-profile:ip:${getClientAddress(request)}`,
			limit: 100,
			windowSeconds: 60,
		}),
	]);
	const exceeded = limits.find((limit) => !limit.allowed);
	if (exceeded) return tooManyRequests(exceeded);

	let raw: unknown;
	try {
		raw = await request.json();
	} catch {
		return new Response("Invalid body", { status: 400 });
	}
	const result = anonProfileSchema.safeParse(raw);
	if (!result.success) {
		return new Response("Invalid body", { status: 400 });
	}
	const payload = result.data;
	const normalizedName = normalizeAnonLeaderboardName(payload.name);
	if (!normalizedName) {
		return new Response("Invalid body", { status: 400 });
	}
	const previousName = payload.previousName;
	await Promise.all([
		updateLeaderboardProfile({
			dateKey,
			participantId,
			name: normalizedName,
			avatarColor: payload.avatarColor,
			image: null,
		}),
		previousName &&
			recordDisplayNameChange({
				participantId,
				previousName,
				name: normalizedName,
			}),
	]);
	return withAnonCookie(
		Response.json({ updated: true, participantId }),
		session.setCookie,
	);
}

function openSseStream(dateKey: string, supportsRefresh: boolean): Response {
	if (!isRedisConfigured()) {
		const emptyStream = new ReadableStream({
			start(controller) {
				const encoder = new TextEncoder();
				controller.enqueue(
					encoder.encode(
						`event: snapshot\ndata: ${JSON.stringify({ dateKey, entries: [] })}\n\n`,
					),
				);
				controller.close();
			},
		});
		return new Response(emptyStream, {
			headers: sseHeaders(),
		});
	}

	const stream = createRedisSseStream({
		channels: [leaderboardChannel(dateKey)],
		event: "update",
		snapshot: () => getLeaderboard(dateKey),
		fallbackSnapshot: { dateKey, entries: [] },
		logPrefix: "[leaderboard:sse]",
		subscribeBeforeSnapshot: true,
		// Older bundles treat every update as a score. Let EventSource reconnect
		// for a fresh snapshot when those tabs receive a moderation refresh.
		reconnectOnMessage: supportsRefresh
			? undefined
			: LEADERBOARD_REFRESH_MESSAGE,
	});

	return new Response(stream, {
		headers: sseHeaders(),
	});
}

function sseHeaders(): HeadersInit {
	return {
		"Content-Type": "text/event-stream; charset=utf-8",
		"Cache-Control": "no-cache, no-transform",
		Connection: "keep-alive",
		"X-Accel-Buffering": "no",
	};
}
