import { z } from "zod";
import { avatarColorSchema } from "@/lib/avatar-color";

export type LeaderboardParticipantKind = "user" | "anon";

const leaderboardEntrySchema = z.object({
	participantId: z.string(),
	kind: z.enum(["user", "anon"]),
	name: z.string(),
	image: z.string().nullable(),
	avatarColor: avatarColorSchema.nullable().optional(),
	wordsFound: z.number(),
	totalWords: z.number(),
	// Clues used while solving: the 3 free clues plus any a friend gave. Fewer
	// ranks higher on the leaderboard.
	clueCount: z.number(),
	// Total guesses made. Breaks ties between players with equal clues: fewer
	// tries ranks higher.
	tryCount: z.number(),
	completedAt: z.string().nullable(),
	updatedAt: z.string(),
});
export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;

export const leaderboardSnapshotSchema = z.object({
	dateKey: z.string(),
	entries: z.array(leaderboardEntrySchema),
});
export type LeaderboardSnapshot = z.infer<typeof leaderboardSnapshotSchema>;

const hiddenReasonSchema = z.enum(["suspect", "banned"]);
export type LeaderboardHiddenReason = z.infer<typeof hiddenReasonSchema>;

const hiddenEntrySchema = z.object({
	entry: leaderboardEntrySchema,
	reason: hiddenReasonSchema,
});
export type HiddenLeaderboardEntry = z.infer<typeof hiddenEntrySchema>;

export const leaderboardViewerSchema = z.object({
	self: hiddenEntrySchema
		.extend({ entry: leaderboardEntrySchema.nullable() })
		.nullable(),
	moderator: z
		.object({
			hidden: z.array(hiddenEntrySchema),
			strikes: z.record(z.string(), z.number()),
			banned: z.array(
				z.object({ participantId: z.string(), name: z.string() }),
			),
		})
		.nullable(),
});
export type LeaderboardViewer = z.infer<typeof leaderboardViewerSchema>;

// Canonical leaderboard ordering, shared by the live ("same day") view and the
// historical ("previous day") view so a board never reorders between them.
// Mirrors the ranking tiers packed into the Redis sorted-set score: words found,
// then fewer clues, then fewer tries, then earlier completion, with updatedAt as
// a stable final tiebreak. Returns a new array; the input is left untouched.
export function sortLeaderboardEntries(
	entries: LeaderboardEntry[],
): LeaderboardEntry[] {
	return [...entries].sort((a, b) => {
		if (b.wordsFound !== a.wordsFound) {
			return b.wordsFound - a.wordsFound;
		}
		if (a.clueCount !== b.clueCount) {
			return a.clueCount - b.clueCount; // fewer clues ranks higher
		}
		if (a.tryCount !== b.tryCount) {
			return a.tryCount - b.tryCount; // fewer tries ranks higher
		}
		const aCompleted = a.completedAt ? new Date(a.completedAt).getTime() : null;
		const bCompleted = b.completedAt ? new Date(b.completedAt).getTime() : null;
		if (aCompleted && bCompleted) return aCompleted - bCompleted;
		if (aCompleted) return -1;
		if (bCompleted) return 1;
		return a.updatedAt.localeCompare(b.updatedAt);
	});
}

const leaderboardDeltaSchema = z.object({
	wordsAdded: z.number(),
	justCompleted: z.boolean(),
});
export type LeaderboardEventDelta = z.infer<typeof leaderboardDeltaSchema>;

const leaderboardEventSchema = z.object({
	type: z.literal("update"),
	dateKey: z.string(),
	entry: leaderboardEntrySchema,
	delta: leaderboardDeltaSchema,
});
export type LeaderboardEvent = z.infer<typeof leaderboardEventSchema>;

export const leaderboardStreamMessageSchema = z.discriminatedUnion("type", [
	leaderboardEventSchema,
	z.object({ type: z.literal("refresh") }),
]);
export type LeaderboardStreamMessage = z.infer<
	typeof leaderboardStreamMessageSchema
>;

export const LEADERBOARD_REFRESH_PARAM = "refresh";

export function userParticipantId(userId: string): string {
	return `user:${userId}`;
}

export function anonParticipantId(deviceId: string): string {
	return `anon:${deviceId}`;
}
