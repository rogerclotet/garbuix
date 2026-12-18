import { captureException } from "@sentry/tanstackstart-react";
import { type AvatarColor, avatarColorSchema } from "@/lib/avatar-color";
import {
	carryGuestLeaderboardModeration,
	getLeaderboardModeration,
	listLeaderboardBans,
	publishIfLeaderboardVisible,
} from "@/lib/leaderboard-moderation.server";
import {
	anonParticipantId,
	type LeaderboardEntry,
	type LeaderboardEvent,
	type LeaderboardEventDelta,
	type LeaderboardParticipantKind,
	type LeaderboardSnapshot,
	type LeaderboardStreamMessage,
	type LeaderboardViewer,
	sortLeaderboardEntries,
	userParticipantId,
} from "@/lib/leaderboard-types";
import { getTodayDateKey, getYesterdayDateKey } from "@/lib/puzzle-dates";
import { getRedis, isRedisConfigured } from "@/lib/redis.server";

export { anonParticipantId, userParticipantId };

const LEADERBOARD_FALLBACK_NAME = "Algú";

export function leaderboardDisplayName(
	preferred: string,
	...fallbacks: Array<string | undefined | null>
): string {
	const trimmedPreferred = preferred.trim();
	if (trimmedPreferred) {
		return trimmedPreferred;
	}
	for (const fallback of fallbacks) {
		const trimmed = fallback?.trim();
		if (trimmed) {
			return trimmed;
		}
	}
	return LEADERBOARD_FALLBACK_NAME;
}

export type AnonProgressClaim = {
	wordsFound: number;
	tryCount: number;
	completedAt: string | null;
};

// Clamps a guest's self-reported progress to what the day's board allows. Every
// found word took a guess, so tries can't trail words; completion only counts
// once every word is found.
export function boundAnonProgress(
	claim: AnonProgressClaim,
	totalWords: number,
): AnonProgressClaim {
	const wordsFound = Math.min(claim.wordsFound, totalWords);
	return {
		wordsFound,
		tryCount: Math.max(claim.tryCount, wordsFound),
		completedAt: wordsFound >= totalWords ? claim.completedAt : null,
	};
}

const TTL_SECONDS = 60 * 60 * 48;
// Ranking tiers, highest priority first, packed into a single sorted-set score:
//   1. words found  — each worth far more than any clue, try, or time delta
//   2. clues used   — fewer is better, so each clue subtracts a fixed amount
//   3. tries used   — fewer is better, breaking ties between equal clues
//   4. completion    — earlier finishers edge ahead, as a sub-1 tiebreak
// Each tier's band is wide enough to dominate every lower tier combined.
const WORDS_FOUND_MULTIPLIER = 1e12;
const CLUE_PENALTY = 1e8;
const TRY_PENALTY = 1e2;
const COMPLETION_HORIZON_MS = 1e14;

function scoreFor(
	wordsFound: number,
	clueCount: number,
	tryCount: number,
	completedAt: string | null,
): number {
	const base =
		wordsFound * WORDS_FOUND_MULTIPLIER -
		clueCount * CLUE_PENALTY -
		tryCount * TRY_PENALTY;
	if (!completedAt) {
		return base;
	}
	// Stays in [0, 1) so it only breaks ties between equal words, clues, and tries.
	const completionComponent = Math.max(
		0,
		1 - new Date(completedAt).getTime() / COMPLETION_HORIZON_MS,
	);
	return base + completionComponent;
}

function scoresKey(dateKey: string): string {
	return `lb:${dateKey}:scores`;
}

function metaKey(dateKey: string, participantId: string): string {
	return `lb:${dateKey}:meta:${participantId}`;
}

function channel(dateKey: string): string {
	// The previous release still publishes unscreened score events while it drains.
	return `lb:${dateKey}:public-events`;
}

async function publishLeaderboardUpdate(event: LeaderboardEvent) {
	const redis = getRedis();
	if (!redis) return;
	try {
		await publishIfLeaderboardVisible(
			event.entry.participantId,
			event.dateKey,
			() => redis.publish(channel(event.dateKey), JSON.stringify(event)),
		);
	} catch (error) {
		captureException(error);
		console.warn("[leaderboard] failed to publish event", error);
	}
}

export const LEADERBOARD_REFRESH_MESSAGE = JSON.stringify({
	type: "refresh",
} satisfies LeaderboardStreamMessage);

export async function refreshLeaderboards(dateKeys: string[] = []) {
	const redis = getRedis();
	if (!redis) return;
	try {
		await Promise.all(
			Array.from(
				new Set([getTodayDateKey(), getYesterdayDateKey(), ...dateKeys]),
				(dateKey) =>
					redis.publish(channel(dateKey), LEADERBOARD_REFRESH_MESSAGE),
			),
		);
	} catch (error) {
		captureException(error);
		console.warn("[leaderboard] failed to publish refresh", error);
	}
}

type RecordProgressInput = {
	dateKey: string;
	participantId: string;
	kind: LeaderboardParticipantKind;
	name: string;
	avatarColor?: AvatarColor | null;
	image: string | null;
	wordsFound: number;
	totalWords: number;
	clueCount: number;
	tryCount: number;
	completedAt: string | null;
	previousWordsFound?: number;
	previousCompletedAt?: string | null;
};

export type RecordProgressResult = {
	recorded: boolean;
	entry: LeaderboardEntry | null;
	delta: LeaderboardEventDelta;
};

export async function recordProgress(
	input: RecordProgressInput,
): Promise<RecordProgressResult> {
	const delta: LeaderboardEventDelta = {
		wordsAdded: Math.max(0, input.wordsFound - (input.previousWordsFound ?? 0)),
		justCompleted: Boolean(input.completedAt && !input.previousCompletedAt),
	};

	if (!isRedisConfigured()) {
		return { recorded: false, entry: null, delta };
	}

	const redis = getRedis();
	if (!redis) {
		return { recorded: false, entry: null, delta };
	}

	const updatedAt = new Date().toISOString();
	const score = scoreFor(
		input.wordsFound,
		input.clueCount,
		input.tryCount,
		input.completedAt,
	);

	const entry: LeaderboardEntry = {
		participantId: input.participantId,
		kind: input.kind,
		name: input.name,
		avatarColor: input.avatarColor,
		image: input.image,
		wordsFound: input.wordsFound,
		totalWords: input.totalWords,
		clueCount: input.clueCount,
		tryCount: input.tryCount,
		completedAt: input.completedAt,
		updatedAt,
	};

	const meta = metaKey(input.dateKey, input.participantId);
	const scores = scoresKey(input.dateKey);

	const pipeline = redis.pipeline();
	pipeline.hset(meta, {
		kind: entry.kind,
		name: entry.name,
		avatarColor: entry.avatarColor ?? "",
		image: entry.image ?? "",
		wordsFound: String(entry.wordsFound),
		totalWords: String(entry.totalWords),
		clueCount: String(entry.clueCount),
		tryCount: String(entry.tryCount),
		completedAt: entry.completedAt ?? "",
		updatedAt: entry.updatedAt,
	});
	pipeline.expire(meta, TTL_SECONDS);
	pipeline.zadd(scores, score, input.participantId);
	pipeline.expire(scores, TTL_SECONDS);

	try {
		await pipeline.exec();
	} catch (error) {
		captureException(error);
		console.warn("[leaderboard] failed to record progress", error);
		return { recorded: false, entry: null, delta };
	}

	// Always broadcast the update, not just on new words/completion: clue and try
	// counts affect the score too (see scoreFor), so a clue-only change still needs
	// to reorder every connected client's live leaderboard. Toasts stay quiet for
	// those since LeaderboardToasts filters on delta.wordsAdded/justCompleted.
	const event: LeaderboardEvent = {
		type: "update",
		dateKey: input.dateKey,
		entry,
		delta,
	};
	await publishLeaderboardUpdate(event);

	return { recorded: true, entry, delta };
}

export async function updateLeaderboardProfile(input: {
	dateKey: string;
	participantId: string;
	name: string;
	avatarColor?: AvatarColor | null;
	image: string | null;
}): Promise<boolean> {
	if (!isRedisConfigured()) {
		return false;
	}
	const redis = getRedis();
	if (!redis) {
		return false;
	}

	const meta = metaKey(input.dateKey, input.participantId);
	let hash: Record<string, string>;
	try {
		hash = await redis.hgetall(meta);
	} catch (error) {
		captureException(error);
		console.warn("[leaderboard] profile read failed", error);
		return false;
	}

	const entry = parseMeta(
		input.participantId,
		hash && Object.keys(hash).length > 0 ? hash : null,
	);
	if (!entry) {
		return false;
	}

	const updatedEntry: LeaderboardEntry = {
		...entry,
		name: input.name,
		avatarColor: input.avatarColor,
		image: input.image,
		updatedAt: new Date().toISOString(),
	};

	const pipeline = redis.pipeline();
	writeLeaderboardEntry(pipeline, input.dateKey, updatedEntry);
	try {
		await pipeline.exec();
	} catch (error) {
		captureException(error);
		console.warn("[leaderboard] profile update failed", error);
		return false;
	}

	const event: LeaderboardEvent = {
		type: "update",
		dateKey: input.dateKey,
		entry: updatedEntry,
		delta: { wordsAdded: 0, justCompleted: false },
	};
	await publishLeaderboardUpdate(event);

	return true;
}

function parseMeta(
	participantId: string,
	hash: Record<string, string> | null,
): LeaderboardEntry | null {
	if (!hash) {
		return null;
	}
	const kind = hash.kind as LeaderboardParticipantKind | undefined;
	if (kind !== "user" && kind !== "anon") {
		return null;
	}
	const name = hash.name ?? "";
	if (!name) {
		return null;
	}
	const wordsFound = Number.parseInt(hash.wordsFound ?? "0", 10);
	const totalWords = Number.parseInt(hash.totalWords ?? "0", 10);
	const clueCount = Number.parseInt(hash.clueCount ?? "0", 10);
	const tryCount = Number.parseInt(hash.tryCount ?? "0", 10);
	return {
		participantId,
		kind,
		name,
		avatarColor: hash.avatarColor
			? avatarColorSchema.safeParse(hash.avatarColor).data
			: null,
		image: hash.image && hash.image.length > 0 ? hash.image : null,
		wordsFound: Number.isFinite(wordsFound) ? wordsFound : 0,
		totalWords: Number.isFinite(totalWords) ? totalWords : 0,
		clueCount: Number.isFinite(clueCount) ? clueCount : 0,
		tryCount: Number.isFinite(tryCount) ? tryCount : 0,
		completedAt:
			hash.completedAt && hash.completedAt.length > 0 ? hash.completedAt : null,
		updatedAt: hash.updatedAt ?? new Date(0).toISOString(),
	};
}

async function getRawLeaderboard(
	dateKey: string,
): Promise<LeaderboardSnapshot> {
	if (!isRedisConfigured()) {
		return { dateKey, entries: [] };
	}
	const redis = getRedis();
	if (!redis) {
		return { dateKey, entries: [] };
	}

	let participantIds: string[];
	try {
		participantIds = await redis.zrevrange(scoresKey(dateKey), 0, -1);
	} catch (error) {
		captureException(error);
		console.warn("[leaderboard] zrevrange failed", error);
		return { dateKey, entries: [] };
	}

	if (participantIds.length === 0) {
		return { dateKey, entries: [] };
	}

	const pipeline = redis.pipeline();
	for (const participantId of participantIds) {
		pipeline.hgetall(metaKey(dateKey, participantId));
	}

	let results: [Error | null, Record<string, string>][] = [];
	try {
		const execResult = (await pipeline.exec()) ?? [];
		results = execResult as [Error | null, Record<string, string>][];
	} catch (error) {
		captureException(error);
		console.warn("[leaderboard] hgetall pipeline failed", error);
		return { dateKey, entries: [] };
	}

	const entries: LeaderboardEntry[] = [];
	for (const [index, participantId] of participantIds.entries()) {
		const [error, hash] = results[index] ?? [null, null];
		if (error) {
			continue;
		}
		const parsed = parseMeta(participantId, hash ?? null);
		if (parsed) {
			entries.push(parsed);
		}
	}

	// Redis returns members in packed-score order, which can break ties (e.g.
	// players with equal words who haven't completed) differently than the live
	// client sort. Apply the shared canonical sort so the same board never
	// reorders between the same-day and previous-day views.
	return { dateKey, entries: sortLeaderboardEntries(entries) };
}

export async function findLeaderboardEntry(
	dateKey: string,
	participantId: string,
) {
	const hash = await getRedis()?.hgetall(metaKey(dateKey, participantId));
	return parseMeta(participantId, hash ?? null);
}

export async function getLeaderboard(
	dateKey: string,
): Promise<LeaderboardSnapshot> {
	const { entries } = await getRawLeaderboard(dateKey);
	const states = await getLeaderboardModeration(
		entries.map((entry) => entry.participantId),
		dateKey,
	);
	return {
		dateKey,
		entries: entries.filter(
			({ participantId }) => !states.get(participantId)?.reason,
		),
	};
}

export async function getLeaderboardViewer({
	dateKey,
	participantId,
	isModerator,
}: {
	dateKey: string;
	participantId: string | null;
	isModerator: boolean;
}): Promise<LeaderboardViewer> {
	if (!isModerator) {
		if (!participantId) return { self: null, moderator: null };
		const state = (
			await getLeaderboardModeration([participantId], dateKey)
		).get(participantId);
		return {
			self: state?.reason
				? {
						reason: state.reason,
						entry: await findLeaderboardEntry(dateKey, participantId),
					}
				: null,
			moderator: null,
		};
	}

	const { entries } = await getRawLeaderboard(dateKey);
	const ids = entries.map((entry) => entry.participantId);
	if (participantId) ids.push(participantId);
	const [states, banned] = await Promise.all([
		getLeaderboardModeration(ids, dateKey),
		listLeaderboardBans(),
	]);
	const ownReason = participantId ? states.get(participantId)?.reason : null;
	return {
		self: ownReason
			? {
					reason: ownReason,
					entry:
						entries.find((entry) => entry.participantId === participantId) ??
						null,
				}
			: null,
		moderator: {
			hidden: entries.flatMap((entry) => {
				const reason = states.get(entry.participantId)?.reason;
				return reason ? [{ entry, reason }] : [];
			}),
			strikes: Object.fromEntries(
				ids.flatMap((id) => {
					const state = states.get(id);
					return state ? [[id, state.strikes]] : [];
				}),
			),
			banned,
		},
	};
}

function writeLeaderboardEntry(
	pipeline: ReturnType<NonNullable<ReturnType<typeof getRedis>>["pipeline"]>,
	dateKey: string,
	entry: LeaderboardEntry,
): void {
	const score = scoreFor(
		entry.wordsFound,
		entry.clueCount,
		entry.tryCount,
		entry.completedAt,
	);
	const meta = metaKey(dateKey, entry.participantId);
	pipeline.hset(meta, {
		kind: entry.kind,
		name: entry.name,
		avatarColor: entry.avatarColor ?? "",
		image: entry.image ?? "",
		wordsFound: String(entry.wordsFound),
		totalWords: String(entry.totalWords),
		clueCount: String(entry.clueCount),
		tryCount: String(entry.tryCount),
		completedAt: entry.completedAt ?? "",
		updatedAt: entry.updatedAt,
	});
	pipeline.expire(meta, TTL_SECONDS);
	pipeline.zadd(scoresKey(dateKey), score, entry.participantId);
	pipeline.expire(scoresKey(dateKey), TTL_SECONDS);
}

export async function mergeAnonLeaderboardEntry(options: {
	dateKey: string;
	deviceId: string;
	userId: string;
	name: string;
	avatarColor?: AvatarColor | null;
	image: string | null;
}): Promise<void> {
	if (!isRedisConfigured()) {
		return;
	}
	const redis = getRedis();
	if (!redis) {
		return;
	}

	const fromId = anonParticipantId(options.deviceId);
	const toId = userParticipantId(options.userId);
	const fromMeta = metaKey(options.dateKey, fromId);
	const toMeta = metaKey(options.dateKey, toId);

	try {
		const readPipeline = redis.pipeline();
		readPipeline.hgetall(fromMeta);
		readPipeline.hgetall(toMeta);
		const readResults = (await readPipeline.exec()) ?? [];
		const [, anonHash] = readResults[0] ?? [null, null];
		const [, userHash] = readResults[1] ?? [null, null];

		const anonEntry = parseMeta(
			fromId,
			anonHash && Object.keys(anonHash).length > 0
				? (anonHash as Record<string, string>)
				: null,
		);
		if (!anonEntry) {
			return;
		}

		const userEntry = parseMeta(
			toId,
			userHash && Object.keys(userHash).length > 0
				? (userHash as Record<string, string>)
				: null,
		);

		const updatedAt = new Date().toISOString();
		const displayName = leaderboardDisplayName(
			options.name,
			userEntry?.name,
			anonEntry.name,
		);
		const mergedEntry: LeaderboardEntry = userEntry
			? {
					...sortLeaderboardEntries([anonEntry, userEntry])[0],
					participantId: toId,
					kind: "user",
					name: displayName,
					avatarColor: options.avatarColor,
					image: options.image,
					updatedAt,
				}
			: {
					...anonEntry,
					participantId: toId,
					kind: "user",
					name: displayName,
					avatarColor: options.avatarColor,
					image: options.image,
					updatedAt,
				};

		const writePipeline = redis.pipeline();
		writePipeline.del(fromMeta);
		writePipeline.zrem(scoresKey(options.dateKey), fromId);
		writeLeaderboardEntry(writePipeline, options.dateKey, mergedEntry);
		const carriedModeration = await carryGuestLeaderboardModeration(
			fromId,
			toId,
			displayName,
			() => writePipeline.exec(),
		);
		// A transfer of existing marks has to commit before the account's row
		// can appear in Redis, because snapshots also check those marks.
		if (carriedModeration) await writePipeline.exec();
		await refreshLeaderboards([options.dateKey]);
	} catch (error) {
		captureException(error);
		console.warn("[leaderboard] mergeAnonLeaderboardEntry failed", error);
	}
}

export async function mergeAnonLeaderboardForUser(options: {
	deviceId: string;
	userId: string;
	name: string;
	avatarColor?: AvatarColor | null;
	image: string | null;
	dateKeys: string[];
}): Promise<void> {
	for (const dateKey of new Set(options.dateKeys)) {
		await mergeAnonLeaderboardEntry({
			dateKey,
			deviceId: options.deviceId,
			userId: options.userId,
			name: options.name,
			avatarColor: options.avatarColor,
			image: options.image,
		});
	}
}

export function leaderboardChannel(dateKey: string): string {
	return channel(dateKey);
}
