import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { leaderboardMarks, leaderboardModeratedGuests } from "@/db/schema";
import { db } from "@/lib/db";
import {
	type LeaderboardHiddenReason,
	userParticipantId,
} from "@/lib/leaderboard-types";

const BAN_THRESHOLD = 3;
const MODERATION_LOCK = 731081305;
const marks = leaderboardMarks;
const guests = leaderboardModeratedGuests;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type ModerationState = {
	strikes: number;
	reason: LeaderboardHiddenReason | null;
};

export function isLeaderboardModerator(
	user:
		| {
				email: string;
				emailVerified: boolean;
		  }
		| null
		| undefined,
): boolean {
	return (
		user?.emailVerified === true &&
		user.email.toLowerCase() === "clotet89@gmail.com"
	);
}

// Moderation changes are rare. The exclusive lock also orders them against
// public score events, which hold its shared counterpart until Redis publishes.
function withModerationWrite<T>(action: (tx: Transaction) => Promise<T>) {
	return db.transaction(async (tx) => {
		await tx.execute(
			sql`select pg_advisory_xact_lock(${MODERATION_LOCK}::bigint)`,
		);
		return action(tx);
	});
}

export async function publishIfLeaderboardVisible(
	participantId: string,
	dateKey: string,
	publish: () => Promise<unknown>,
) {
	await db.transaction(async (tx) => {
		await tx.execute(
			sql`select pg_advisory_xact_lock_shared(${MODERATION_LOCK}::bigint)`,
		);
		const states = await getLeaderboardModeration([participantId], dateKey, tx);
		if (!states.get(participantId)?.reason) await publish();
	});
}

export async function getLeaderboardModeration(
	participantIds: string[],
	dateKey: string,
	database: Pick<typeof db, "select"> = db,
): Promise<Map<string, ModerationState>> {
	if (participantIds.length === 0) return new Map();

	const aliases = database
		.select()
		.from(guests)
		.where(inArray(guests.guestParticipantId, participantIds))
		.as("aliases");
	const rows = await database
		.select({
			participantId: marks.participantId,
			guestId: aliases.guestParticipantId,
			dateKey: marks.dateKey,
		})
		.from(marks)
		.leftJoin(aliases, eq(aliases.userParticipantId, marks.participantId))
		.where(
			and(
				isNull(marks.clearedAt),
				or(
					inArray(marks.participantId, participantIds),
					sql`${aliases.guestParticipantId} is not null`,
				),
			),
		);

	const datesById = new Map<string, Set<string>>();
	for (const row of rows) {
		for (const id of [row.participantId, row.guestId]) {
			if (!id) continue;
			const dates = datesById.get(id) ?? new Set<string>();
			dates.add(row.dateKey);
			datesById.set(id, dates);
		}
	}
	return new Map(
		Array.from(datesById, ([id, dates]) => [
			id,
			{
				strikes: dates.size,
				reason:
					dates.size >= BAN_THRESHOLD
						? "banned"
						: dates.has(dateKey)
							? "suspect"
							: null,
			},
		]),
	);
}

export async function listLeaderboardBans() {
	const rows = await db
		.select({
			participantId: marks.participantId,
			name: marks.name,
		})
		.from(marks)
		.where(isNull(marks.clearedAt))
		.orderBy(desc(marks.markedAt));
	const players = new Map<string, { name: string; count: number }>();
	for (const { participantId, name } of rows) {
		const player = players.get(participantId) ?? { name, count: 0 };
		player.count++;
		players.set(participantId, player);
	}
	return Array.from(players).flatMap(([participantId, { name, count }]) =>
		count >= BAN_THRESHOLD ? [{ participantId, name }] : [],
	);
}

async function canonicalParticipantId(tx: Transaction, participantId: string) {
	const [alias] = await tx
		.select({ id: guests.userParticipantId })
		.from(guests)
		.where(eq(guests.guestParticipantId, participantId));
	return alias?.id ?? participantId;
}

function activeMarks(tx: Transaction, participantId: string) {
	return tx
		.select()
		.from(marks)
		.where(
			and(eq(marks.participantId, participantId), isNull(marks.clearedAt)),
		);
}

type ModerationAction =
	| {
			kind: "mark";
			dateKey: string;
			confirmBan: boolean;
			readName: () => Promise<string | null>;
	  }
	| { kind: "undo"; dateKey: string }
	| { kind: "unban" };

export async function moderateLeaderboardParticipant(
	participantId: string,
	moderatorId: string,
	action: ModerationAction,
): Promise<"changed" | "unchanged" | "confirm-ban" | "not-found"> {
	return withModerationWrite(async (tx) => {
		const id = await canonicalParticipantId(tx, participantId);
		const active = await activeMarks(tx, id);
		const banned = active.length >= BAN_THRESHOLD;
		switch (action.kind) {
			case "mark": {
				if (
					id === userParticipantId(moderatorId) ||
					banned ||
					active.some((mark) => mark.dateKey === action.dateKey)
				) {
					return "unchanged";
				}
				const name = await action.readName();
				if (name == null) return "not-found";
				if (active.length + 1 === BAN_THRESHOLD && !action.confirmBan)
					return "confirm-ban";
				await tx.insert(marks).values({
					id: randomUUID(),
					participantId: id,
					dateKey: action.dateKey,
					name,
					markedBy: moderatorId,
				});
				return "changed";
			}
			case "undo": {
				const mark = active.find(({ dateKey }) => dateKey === action.dateKey);
				if (!mark || banned) return "unchanged";
				await tx
					.update(marks)
					.set({ clearedAt: new Date() })
					.where(eq(marks.id, mark.id));
				if (active.length === 1) {
					await tx.delete(guests).where(eq(guests.userParticipantId, id));
				}
				return "changed";
			}
			case "unban":
				if (!banned) return "unchanged";
				await tx
					.update(marks)
					.set({ clearedAt: new Date() })
					.where(and(eq(marks.participantId, id), isNull(marks.clearedAt)));
				await tx.delete(guests).where(eq(guests.userParticipantId, id));
				return "changed";
		}
	});
}

export async function carryGuestLeaderboardModeration(
	guestParticipantId: string,
	userParticipantId: string,
	name: string,
	mergeUnmarkedGuest?: () => Promise<unknown>,
) {
	return withModerationWrite(async (tx) => {
		const source = await canonicalParticipantId(tx, guestParticipantId);
		// A shared browser must never transfer one account's strikes to another.
		const active =
			source === guestParticipantId
				? await activeMarks(tx, guestParticipantId)
				: [];
		if (active.length === 0) {
			// Retire the guest row before releasing the lock, so it cannot acquire
			// a first mark between checking for strikes and moving the score.
			await mergeUnmarkedGuest?.();
			return false;
		}
		await tx.insert(guests).values({ guestParticipantId, userParticipantId });
		await tx
			.insert(marks)
			.values(
				active.map((mark) => ({
					...mark,
					id: randomUUID(),
					participantId: userParticipantId,
					name,
				})),
			)
			.onConflictDoNothing();
		await tx
			.update(marks)
			.set({ clearedAt: new Date() })
			.where(
				inArray(
					marks.id,
					active.map((mark) => mark.id),
				),
			);
		return true;
	});
}
