import { inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

vi.hoisted(() => {
	vi.stubEnv(
		"DATABASE_URL",
		process.env.TEST_DATABASE_URL ?? "postgres://test:test@127.0.0.1:1/unused",
	);
	vi.stubEnv("REDIS_URL", process.env.TEST_REDIS_URL ?? "");
});

import { leaderboardMarks, leaderboardModeratedGuests } from "@/db/schema";
import { db, sql } from "@/lib/db";
import {
	getLeaderboard,
	getLeaderboardViewer,
	recordProgress,
} from "@/lib/leaderboard.server";
import {
	carryGuestLeaderboardModeration,
	moderateLeaderboardParticipant,
	publishIfLeaderboardVisible,
} from "@/lib/leaderboard-moderation.server";
import { getRedis } from "@/lib/redis.server";

const dates = ["2001-01-01", "2001-01-02", "2001-01-03", "2001-01-04"];
const guest = `anon:${crypto.randomUUID()}`;
const account = `user:${crypto.randomUUID()}`;

beforeAll(async () => {
	if (process.env.TEST_DATABASE_URL && process.env.TEST_REDIS_URL) {
		await migrate(db, { migrationsFolder: "./drizzle" });
	}
});

afterAll(async () => {
	const redis = getRedis();
	if (redis && process.env.TEST_DATABASE_URL) {
		for (const date of dates) {
			await redis.zrem(`lb:${date}:scores`, guest, account);
			await redis.del(`lb:${date}:meta:${guest}`, `lb:${date}:meta:${account}`);
		}
		await db
			.delete(leaderboardMarks)
			.where(inArray(leaderboardMarks.participantId, [guest, account]));
		await db
			.delete(leaderboardModeratedGuests)
			.where(inArray(leaderboardModeratedGuests.guestParticipantId, [guest]));
	}
	redis?.disconnect();
	await sql.end();
	vi.unstubAllEnvs();
});

it.skipIf(!process.env.TEST_DATABASE_URL || !process.env.TEST_REDIS_URL)(
	"keeps moderated scores private, counts distinct puzzle dates, and restores available scores on unban",
	async () => {
		const record = (dateKey: string, participantId = guest) =>
			recordProgress({
				dateKey,
				participantId,
				kind: participantId === guest ? "anon" : "user",
				name: "Pinyol",
				image: null,
				wordsFound: 15,
				totalWords: 15,
				clueCount: 0,
				tryCount: 15,
				completedAt: `${dateKey}T12:00:00.000Z`,
			});
		const mark = (dateKey: string, participantId = guest, confirmBan = false) =>
			moderateLeaderboardParticipant(participantId, "owner", {
				kind: "mark",
				dateKey,
				confirmBan,
				readName: async () => "Pinyol",
			});
		const view = (
			dateKey: string,
			participantId: string | null,
			isModerator = false,
		) => getLeaderboardViewer({ dateKey, participantId, isModerator });
		const [day1, day2, day3, day4] = dates;
		await record(day1);
		await record(day2);
		expect(await Promise.all([mark(day1), mark(day1)])).toEqual(
			expect.arrayContaining(["changed", "unchanged"]),
		);
		expect((await getLeaderboard(day1)).entries).not.toContainEqual(
			expect.objectContaining({ participantId: guest }),
		);
		expect((await getLeaderboard(day2)).entries).toContainEqual(
			expect.objectContaining({ participantId: guest }),
		);
		expect(await view(day1, null)).toEqual({ self: null, moderator: null });
		expect((await view(day1, guest)).self).toMatchObject({
			reason: "suspect",
			entry: { participantId: guest },
		});
		expect((await view(day1, null, true)).moderator?.hidden).toContainEqual(
			expect.objectContaining({
				reason: "suspect",
				entry: expect.objectContaining({ participantId: guest }),
			}),
		);

		await mark(day2);
		await mark(day2, account);
		expect(
			await carryGuestLeaderboardModeration(guest, account, "Pinyol"),
		).toBe(true);
		await record(day3, account);
		expect(await mark(day3, account)).toBe("confirm-ban");
		expect(await mark(day3, account, true)).toBe("changed");
		await record(day4, account);
		expect((await getLeaderboard(day4)).entries).not.toContainEqual(
			expect.objectContaining({ participantId: account }),
		);
		expect((await view(day4, account)).self).toMatchObject({
			reason: "banned",
			entry: { participantId: account },
		});
		expect((await view(day4, guest)).self?.reason).toBe("banned");
		const publish = vi.fn(async () => {});
		await publishIfLeaderboardVisible(account, day4, publish);
		expect(publish).not.toHaveBeenCalled();

		await moderateLeaderboardParticipant(account, "owner", { kind: "unban" });
		expect((await getLeaderboard(day3)).entries).toContainEqual(
			expect.objectContaining({ participantId: account }),
		);
		expect((await getLeaderboard(day1)).entries).toContainEqual(
			expect.objectContaining({ participantId: guest }),
		);
		expect((await view(day4, account)).self).toBeNull();
		await publishIfLeaderboardVisible(account, day4, publish);
		expect(publish).toHaveBeenCalledOnce();
		expect(await mark(day4, account)).toBe("changed");
	},
);
