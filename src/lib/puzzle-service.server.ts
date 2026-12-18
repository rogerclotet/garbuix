import { getRequestHeaders } from "@tanstack/react-start/server";
import { eq, sql } from "drizzle-orm";
import { user } from "@/db/auth-schema";
import { auth } from "@/lib/auth";
import type { AvatarColor } from "@/lib/avatar-color";
import { db } from "@/lib/db";
import { recordDisplayNameChange } from "@/lib/display-name-history.server";
import {
	leaderboardDisplayName,
	updateLeaderboardProfile,
	userParticipantId,
} from "@/lib/leaderboard.server";
import { openAnswerCapsule } from "@/lib/puzzle-crypto";
import { getNextRolloverAt, getTodayDateKey } from "@/lib/puzzle-dates";
import {
	DailyPuzzleNotFoundError,
	getDailyValidNormalizedGuesses,
	readDailyPuzzleRow,
} from "@/lib/puzzle-generation.server";
import { getHistoryEntriesForUser } from "@/lib/puzzle-history.server";
import { toPlayedPublicSnapshot } from "@/lib/puzzle-snapshot";
import type {
	DailyPuzzlePublic,
	PuzzleProgressState,
	SessionUser,
} from "@/lib/puzzle-types";
import {
	normalizeDisplayNameInput,
	resolveAvatarImage,
	resolveDisplayName,
} from "@/lib/user-profile";

// Keep the existing entry points while the implementations have focused owners.
export {
	checkDailyPuzzleExists,
	DailyPuzzleNotFoundError,
	ensureDailyPuzzleSnapshot,
	PUZZLE_ALGORITHM_VERSION,
	readDailyPuzzleRow,
	triggerDailyPuzzleGeneration,
} from "@/lib/puzzle-generation.server";
export {
	type AccountHistoryPage,
	getHistoryEntriesForUser,
	getHistoryEntriesPageForUser,
	getHistoryPageDataForUser,
	getHistoryStatsForUser,
	importAnonymousProgressForUser,
} from "@/lib/puzzle-history.server";
export { publishLeaderboardForUser } from "@/lib/puzzle-leaderboard.server";
export {
	getWordCluesData,
	syncPuzzleEventsForUser,
} from "@/lib/puzzle-progress.server";
export {
	addPeerClueWordIds,
	getUserPuzzleProgressData,
} from "@/lib/puzzle-progress-store.server";

function toSessionUser(
	sessionData: Awaited<ReturnType<typeof getAuthSession>>,
	profile?: {
		displayName: string | null;
		avatarColor?: AvatarColor | null;
		useGoogleAvatar: boolean;
	} | null,
): SessionUser {
	if (!sessionData) {
		return null;
	}
	const userRecord = {
		name: sessionData.user.name,
		displayName: profile?.displayName ?? null,
		image: sessionData.user.image,
		useGoogleAvatar: profile?.useGoogleAvatar ?? true,
	};
	return {
		id: sessionData.user.id,
		name: resolveDisplayName(userRecord),
		displayName: profile?.displayName ?? null,
		email: sessionData.user.email,
		image: resolveAvatarImage(userRecord),
		avatarColor: profile?.avatarColor ?? null,
		googleImage: sessionData.user.image ?? null,
		useGoogleAvatar: profile?.useGoogleAvatar ?? true,
	};
}

async function getUserProfileFields(userId: string) {
	const profiles = await db
		.select({
			displayName: user.displayName,
			avatarColor: user.avatarColor,
			useGoogleAvatar: user.useGoogleAvatar,
		})
		.from(user)
		.where(eq(user.id, userId))
		.limit(1);
	return profiles[0] ?? null;
}

async function toEnrichedSessionUser(
	sessionData: Awaited<ReturnType<typeof getAuthSession>>,
): Promise<SessionUser> {
	if (!sessionData) {
		return null;
	}
	const profile = await getUserProfileFields(sessionData.user.id);
	return toSessionUser(sessionData, profile);
}

export async function getAuthSession() {
	const headers = new Headers(getRequestHeaders());
	return auth.api.getSession({
		headers,
	});
}

export async function getDailyPuzzlePublicData(dateKey = getTodayDateKey()) {
	const puzzle = await readDailyPuzzleRow(dateKey);
	if (!puzzle) {
		throw new DailyPuzzleNotFoundError(dateKey);
	}

	const sessionData = await getAuthSession();
	const historyEntries = sessionData
		? await getHistoryEntriesForUser(sessionData.user.id)
		: null;
	const publicSnapshot = await toPlayedPublicSnapshot({
		publicSnapshot: puzzle.publicSnapshotJson,
		privateSnapshot: puzzle.privateSnapshotJson,
	});

	return {
		historyEntries,
		puzzle: {
			...publicSnapshot,
			validNormalizedGuesses: getDailyValidNormalizedGuesses(
				publicSnapshot.letters,
			),
		},
		rolloverAt: getNextRolloverAt().toISOString(),
		sessionUser: await toEnrichedSessionUser(sessionData),
	};
}

export async function getSessionUserData() {
	return toEnrichedSessionUser(await getAuthSession());
}

// Bumps the lifetime "clues given" counter shown on the profile, called whenever
// a signed-in player successfully answers someone else's clue request. Anonymous
// responders have no user row to credit, so callers only invoke this for known
// users (see handleRespond).
export async function incrementCluesGivenCount(userId: string): Promise<void> {
	await db
		.update(user)
		.set({ cluesGivenCount: sql`${user.cluesGivenCount} + 1` })
		.where(eq(user.id, userId));
}

export async function updateUserProfileData(input: {
	userId: string;
	displayName?: string;
	avatarColor?: AvatarColor | null;
	useGoogleAvatar?: boolean;
}) {
	const normalizedName =
		input.displayName === undefined
			? undefined
			: normalizeDisplayNameInput(input.displayName);

	if (normalizedName === null) {
		throw new Error("Invalid display name");
	}

	const fields = {
		name: user.name,
		displayName: user.displayName,
		image: user.image,
		avatarColor: user.avatarColor,
		useGoogleAvatar: user.useGoogleAvatar,
	};
	const hasUpdate =
		normalizedName !== undefined ||
		input.useGoogleAvatar !== undefined ||
		input.avatarColor !== undefined;
	const { saved, previousName, changedAt } = await db.transaction(
		async (tx) => {
			const query = tx
				.select(fields)
				.from(user)
				.where(eq(user.id, input.userId));
			// Lock the row so overlapping saves each see the name they replace.
			const [previous] = await (hasUpdate ? query.for("update") : query);
			if (!previous) throw new Error("User not found");
			const previousName = resolveDisplayName(previous);
			if (!hasUpdate)
				return { saved: previous, previousName, changedAt: new Date() };

			const oauthName = previous.name.trim();
			const normalizedOauthName =
				normalizeDisplayNameInput(oauthName) ?? oauthName;
			const [saved] = await tx
				.update(user)
				.set({
					displayName:
						normalizedName === normalizedOauthName ? null : normalizedName,
					avatarColor: input.avatarColor,
					useGoogleAvatar: input.useGoogleAvatar,
				})
				.where(eq(user.id, input.userId))
				.returning(fields);
			return { saved, previousName, changedAt: new Date() };
		},
	);
	const name = resolveDisplayName(saved);
	const image = resolveAvatarImage(saved);
	const profile = {
		displayName: saved.displayName,
		avatarColor: saved.avatarColor,
		useGoogleAvatar: saved.useGoogleAvatar,
		name,
		image,
	};
	if (!hasUpdate) return profile;

	const participantId = userParticipantId(input.userId);
	await recordDisplayNameChange({
		participantId,
		previousName,
		name,
		changedAt,
	});

	try {
		await updateLeaderboardProfile({
			dateKey: getTodayDateKey(),
			participantId,
			name: leaderboardDisplayName(name),
			avatarColor: saved.avatarColor,
			image,
		});
	} catch (error) {
		console.warn("[leaderboard] profile refresh failed", error);
	}

	return profile;
}

export async function decodeRevealedWords(
	puzzle: DailyPuzzlePublic,
	progress: PuzzleProgressState,
) {
	const entries = await Promise.all(
		puzzle.wordSlots
			.filter((slot) => progress.guessedWordIds.includes(slot.id))
			.map(async (slot) => {
				const unlockToken = progress.revealedWordTokens[String(slot.id)];
				if (!unlockToken) return null;
				return [
					slot.id,
					await openAnswerCapsule(slot.answerCapsule, unlockToken),
				] as const;
			}),
	);

	return Object.fromEntries(
		entries.filter(Boolean) as Array<readonly [number, string]>,
	);
}
