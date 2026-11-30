import { randomUUID } from "node:crypto";
import { captureException } from "@sentry/tanstackstart-react";
import { z } from "zod";
import { getRedis } from "@/lib/redis.server";

const RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;
const PAGE_SIZE = 25;
const HISTORY_KEY = "display-name-history";

const nameChangeSchema = z.object({
	participantId: z.string(),
	previousName: z.string(),
	name: z.string(),
	changedAt: z.iso.datetime(),
});

type NameChange = z.infer<typeof nameChangeSchema>;

// All index members have score zero, so the timestamp prefix orders them and
// the UUID gives each change a stable pagination cursor.
export const nameHistoryCursorSchema = z
	.string()
	.regex(/^\d{13}:[\da-f-]{36}$/);

function timestampPrefix(time: number): string {
	return `${String(time).padStart(13, "0")}:`;
}

function firstRetainedTimestamp(): string {
	return timestampPrefix(Date.now() - RETENTION_MS + 1);
}

export async function recordDisplayNameChange(
	change: Omit<NameChange, "changedAt"> & { changedAt?: Date },
): Promise<void> {
	if (change.previousName === change.name) return;
	const redis = getRedis();
	if (!redis) return;

	const changedAt = change.changedAt ?? new Date();
	const time = changedAt.getTime();
	const id = `${timestampPrefix(time)}${randomUUID()}`;
	const { participantId, previousName, name } = change;

	try {
		// Keep only ids in the index. Each record has its own expiry, even when
		// new changes keep the index alive.
		const results = await redis
			.multi()
			.zremrangebylex(HISTORY_KEY, "-", `(${firstRetainedTimestamp()}`)
			.set(
				`${HISTORY_KEY}:${id}`,
				JSON.stringify({ participantId, previousName, name, changedAt }),
				"PXAT",
				time + RETENTION_MS,
			)
			.zadd(HISTORY_KEY, 0, id)
			.pexpire(HISTORY_KEY, RETENTION_MS)
			.exec();
		const failure = results?.find(([error]) => error);
		if (failure) throw failure[0];
	} catch (error) {
		captureException(error);
		console.warn("[display-name-history] write failed");
	}
}

export async function readDisplayNameHistory(cursor?: string) {
	const redis = getRedis();
	if (!redis) throw new Error("Name history is unavailable");

	const ids = await redis.zrevrangebylex(
		HISTORY_KEY,
		cursor ? `(${cursor}` : "+",
		`[${firstRetainedTimestamp()}`,
		"LIMIT",
		0,
		PAGE_SIZE + 1,
	);
	const pageIds = ids.slice(0, PAGE_SIZE);
	const nextCursor = ids.length > PAGE_SIZE ? (pageIds.at(-1) ?? null) : null;
	if (pageIds.length === 0) return { entries: [], nextCursor };

	const records = await redis.mget(
		...pageIds.map((id) => `${HISTORY_KEY}:${id}`),
	);
	const entries = records.flatMap((record, index) => {
		if (record === null) return [];
		const parsed = nameChangeSchema.safeParse(JSON.parse(record));
		return parsed.success ? [{ id: pageIds[index], ...parsed.data }] : [];
	});

	return { entries, nextCursor };
}
