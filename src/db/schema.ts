import { relations, sql } from "drizzle-orm";
import {
	boolean,
	date,
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import { account, session, user, verification } from "@/db/auth-schema";
import type {
	DailyPuzzlePrivate,
	DailyPuzzlePublic,
	HistorySummaryEntry,
	PuzzleProgressState,
} from "@/lib/puzzle-types";
import type {
	QuadratPuzzlePrivate,
	QuadratPuzzlePublic,
} from "@/lib/quadrat-types";
import type { SyllablePuzzlePublic } from "@/lib/syllable-types";

type StoredPuzzleEventPayload = Record<string, unknown>;

export const leaderboardMarks = pgTable(
	"leaderboard_marks",
	{
		id: text("id").primaryKey(),
		participantId: text("participant_id").notNull(),
		dateKey: date("date_key").notNull(),
		name: text("name").notNull(),
		markedBy: text("marked_by").notNull(),
		markedAt: timestamp("marked_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		clearedAt: timestamp("cleared_at", { withTimezone: true }),
	},
	(table) => [
		uniqueIndex("leaderboard_marks_active_date_idx")
			.on(table.participantId, table.dateKey)
			.where(sql`${table.clearedAt} is null`),
	],
);

// A guest identity joins an account when moderated leaderboard progress is
// imported. Future marks and an eventual reinstatement then apply to both.
export const leaderboardModeratedGuests = pgTable(
	"leaderboard_moderated_guests",
	{
		guestParticipantId: text("guest_participant_id").primaryKey(),
		userParticipantId: text("user_participant_id").notNull(),
	},
);

// Separate tables keep Mini out of regular history, imports and leaderboards.
export const miniPuzzles = pgTable("mini_puzzles", {
	id: text("id").primaryKey(),
	dateKey: date("date_key").notNull().unique(),
	publicSnapshotJson: jsonb("public_snapshot_json")
		.$type<DailyPuzzlePublic>()
		.notNull(),
	privateSnapshotJson: jsonb("private_snapshot_json")
		.$type<DailyPuzzlePrivate>()
		.notNull(),
});

export const miniProgress = pgTable(
	"mini_progress",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		puzzleId: text("puzzle_id")
			.notNull()
			.references(() => miniPuzzles.id, { onDelete: "cascade" }),
		progressJson: jsonb("progress_json").$type<PuzzleProgressState>().notNull(),
	},
	(table) => [
		uniqueIndex("mini_progress_user_puzzle_idx").on(
			table.userId,
			table.puzzleId,
		),
	],
);

export const syllablePuzzles = pgTable("syllable_puzzles", {
	id: text("id").primaryKey(),
	dateKey: date("date_key").notNull().unique(),
	publicSnapshotJson: jsonb("public_snapshot_json")
		.$type<SyllablePuzzlePublic>()
		.notNull(),
	privateSnapshotJson: jsonb("private_snapshot_json")
		.$type<DailyPuzzlePrivate>()
		.notNull(),
});

export const syllableProgress = pgTable(
	"syllable_progress",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		puzzleId: text("puzzle_id")
			.notNull()
			.references(() => syllablePuzzles.id, { onDelete: "cascade" }),
		progressJson: jsonb("progress_json").$type<PuzzleProgressState>().notNull(),
	},
	(table) => [
		uniqueIndex("syllable_progress_user_puzzle_idx").on(
			table.userId,
			table.puzzleId,
		),
	],
);

export const quadratPuzzles = pgTable("quadrat_puzzles", {
	id: text("id").primaryKey(),
	dateKey: date("date_key").notNull().unique(),
	publicSnapshotJson: jsonb("public_snapshot_json")
		.$type<QuadratPuzzlePublic>()
		.notNull(),
	privateSnapshotJson: jsonb("private_snapshot_json")
		.$type<QuadratPuzzlePrivate>()
		.notNull(),
});

export const quadratProgress = pgTable(
	"quadrat_progress",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		puzzleId: text("puzzle_id")
			.notNull()
			.references(() => quadratPuzzles.id, { onDelete: "cascade" }),
		progressJson: jsonb("progress_json").$type<PuzzleProgressState>().notNull(),
	},
	(table) => [
		uniqueIndex("quadrat_progress_user_puzzle_idx").on(
			table.userId,
			table.puzzleId,
		),
	],
);

// The classic clue table points at daily_puzzles, so Quadrat keeps its own.
export const quadratWordClues = pgTable(
	"quadrat_word_clues",
	{
		id: text("id").primaryKey(),
		puzzleId: text("puzzle_id")
			.notNull()
			.references(() => quadratPuzzles.id, { onDelete: "cascade" }),
		wordId: integer("word_id").notNull(),
		normalizedWord: text("normalized_word").notNull(),
		model: text("model").notNull(),
		clue: text("clue").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		uniqueIndex("quadrat_word_clues_puzzle_word_idx").on(
			table.puzzleId,
			table.wordId,
		),
	],
);

export const dailyPuzzles = pgTable(
	"daily_puzzles",
	{
		id: text("id").primaryKey(),
		dateKey: date("date_key").notNull(),
		seed: integer("seed").notNull(),
		algorithmVersion: text("algorithm_version").notNull(),
		dictionaryVersion: text("dictionary_version").notNull(),
		wordCount: integer("word_count").notNull(),
		publicSnapshotJson: jsonb("public_snapshot_json")
			.$type<DailyPuzzlePublic>()
			.notNull(),
		privateSnapshotJson: jsonb("private_snapshot_json")
			.$type<DailyPuzzlePrivate>()
			.notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		uniqueIndex("daily_puzzles_date_key_idx").on(table.dateKey),
		uniqueIndex("daily_puzzles_seed_idx").on(table.seed),
	],
);

export const userPuzzleProgress = pgTable(
	"user_puzzle_progress",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		puzzleId: text("puzzle_id")
			.notNull()
			.references(() => dailyPuzzles.id, { onDelete: "cascade" }),
		guessHashes: jsonb("guess_hashes")
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		guessedWordIds: jsonb("guessed_word_ids")
			.$type<number[]>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		revealedWordTokens: jsonb("revealed_word_tokens")
			.$type<Record<string, string>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		hintedCells: jsonb("hinted_cells")
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		clueWordIds: jsonb("clue_word_ids")
			.$type<number[]>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		hintsUsed: integer("hints_used").notNull().default(0),
		// Words a friend delivered a clue for. Written by the server on delivery,
		// never by progress sync: the inbox that drives the live count only lives
		// in Redis for a day, so history needs its own copy.
		peerClueWordIds: jsonb("peer_clue_word_ids")
			.$type<number[]>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		guessCount: integer("guess_count").notNull().default(0),
		bonusWordsFound: integer("bonus_words_found").notNull().default(0),
		shuffledLetters: jsonb("shuffled_letters")
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		completedAt: timestamp("completed_at", { withTimezone: true }),
		lastSyncedAt: timestamp("last_synced_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		uniqueIndex("user_puzzle_progress_user_puzzle_idx").on(
			table.userId,
			table.puzzleId,
		),
		index("user_puzzle_progress_user_idx").on(table.userId),
	],
);

export const userPuzzleEvents = pgTable(
	"user_puzzle_events",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		puzzleId: text("puzzle_id")
			.notNull()
			.references(() => dailyPuzzles.id, { onDelete: "cascade" }),
		deviceId: text("device_id").notNull(),
		clientEventId: text("client_event_id").notNull(),
		type: text("type").notNull(),
		payload: jsonb("payload").$type<StoredPuzzleEventPayload>().notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		uniqueIndex("user_puzzle_events_dedupe_idx").on(
			table.userId,
			table.puzzleId,
			table.deviceId,
			table.clientEventId,
		),
		index("user_puzzle_events_user_idx").on(table.userId),
	],
);

export const legacyImportedResults = pgTable(
	"legacy_imported_results",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		dateKey: date("date_key").notNull(),
		seed: integer("seed"),
		totalWords: integer("total_words").notNull(),
		guessedWords: integer("guessed_words").notNull(),
		guessCount: integer("guess_count").notNull(),
		hintsUsed: integer("hints_used").notNull(),
		completed: boolean("completed").notNull(),
		lastUpdated: timestamp("last_updated", { withTimezone: true }).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		uniqueIndex("legacy_imported_results_user_date_idx").on(
			table.userId,
			table.dateKey,
		),
		index("legacy_imported_results_user_idx").on(table.userId),
		index("legacy_imported_results_date_idx").on(table.dateKey),
	],
);

export const puzzleWordClues = pgTable(
	"puzzle_word_clues",
	{
		id: text("id").primaryKey(),
		puzzleId: text("puzzle_id")
			.notNull()
			.references(() => dailyPuzzles.id, { onDelete: "cascade" }),
		wordId: integer("word_id").notNull(),
		normalizedWord: text("normalized_word").notNull(),
		sonnetModel: text("sonnet_model").notNull(),
		sonnetClue: text("sonnet_clue").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		uniqueIndex("puzzle_word_clues_puzzle_word_idx").on(
			table.puzzleId,
			table.wordId,
		),
		index("puzzle_word_clues_puzzle_idx").on(table.puzzleId),
	],
);

export const dailyPuzzleRelations = relations(dailyPuzzles, ({ many }) => ({
	progress: many(userPuzzleProgress),
	events: many(userPuzzleEvents),
	wordClues: many(puzzleWordClues),
}));

export const puzzleWordCluesRelations = relations(
	puzzleWordClues,
	({ one }) => ({
		puzzle: one(dailyPuzzles, {
			fields: [puzzleWordClues.puzzleId],
			references: [dailyPuzzles.id],
		}),
	}),
);

export const userPuzzleProgressRelations = relations(
	userPuzzleProgress,
	({ one }) => ({
		puzzle: one(dailyPuzzles, {
			fields: [userPuzzleProgress.puzzleId],
			references: [dailyPuzzles.id],
		}),
		player: one(user, {
			fields: [userPuzzleProgress.userId],
			references: [user.id],
		}),
	}),
);

export const userPuzzleEventsRelations = relations(
	userPuzzleEvents,
	({ one }) => ({
		puzzle: one(dailyPuzzles, {
			fields: [userPuzzleEvents.puzzleId],
			references: [dailyPuzzles.id],
		}),
		player: one(user, {
			fields: [userPuzzleEvents.userId],
			references: [user.id],
		}),
	}),
);

export const legacyImportedResultsRelations = relations(
	legacyImportedResults,
	({ one }) => ({
		player: one(user, {
			fields: [legacyImportedResults.userId],
			references: [user.id],
		}),
	}),
);

export const authSchema = {
	account,
	session,
	user,
	verification,
};

export const puzzleSchema = {
	dailyPuzzles,
	legacyImportedResults,
	userPuzzleEvents,
	userPuzzleProgress,
	puzzleWordClues,
};

export type DbPuzzleProgressRow = typeof userPuzzleProgress.$inferSelect;
export type DbLegacyHistoryRow = typeof legacyImportedResults.$inferSelect;
export type DbHistoryRow = HistorySummaryEntry;
export type DbPuzzleProgress = PuzzleProgressState;

// One credit per delivery, even on concurrent retries. No clue text or liker identity.
export const clueLikes = pgTable(
	"clue_likes",
	{
		deliveryId: text("delivery_id").primaryKey(),
		responderId: text("responder_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
	},
	(table) => [index("clue_likes_responder_idx").on(table.responderId)],
);
