import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	clueHelpGivenKey,
	clueInboxKey,
	pendingRequestsKey,
} from "@/lib/clue-request-types";

// A minimal in-memory stand-in for the Redis client: hash commands plus a
// chainable pipeline, enough to exercise the clue-request store/load paths.
class FakeRedis {
	store = new Map<string, Map<string, string>>();
	sets = new Map<string, Set<string>>();
	published: Array<{ channel: string; message: string }> = [];

	private hash(key: string): Map<string, string> {
		let h = this.store.get(key);
		if (!h) {
			h = new Map();
			this.store.set(key, h);
		}
		return h;
	}

	async hget(key: string, field: string): Promise<string | null> {
		return this.store.get(key)?.get(field) ?? null;
	}

	async hgetall(key: string): Promise<Record<string, string>> {
		const h = this.store.get(key);
		return h ? Object.fromEntries(h) : {};
	}

	async hdel(key: string, ...fields: string[]): Promise<number> {
		const h = this.store.get(key);
		if (!h) return 0;
		let removed = 0;
		for (const field of fields) {
			if (h.delete(field)) removed += 1;
		}
		return removed;
	}

	async smembers(key: string): Promise<string[]> {
		return [...(this.sets.get(key) ?? [])];
	}

	async publish(channel: string, message: string): Promise<number> {
		this.published.push({ channel, message });
		return 0;
	}

	pipeline() {
		const ops: Array<() => void> = [];
		const chain = {
			hset: (key: string, field: string, value: string) => {
				ops.push(() => this.hash(key).set(field, value));
				return chain;
			},
			sadd: (key: string, ...members: string[]) => {
				ops.push(() => {
					const set = this.sets.get(key) ?? new Set<string>();
					for (const member of members) set.add(member);
					this.sets.set(key, set);
				});
				return chain;
			},
			expire: () => chain,
			exec: async () => {
				for (const op of ops) op();
				return [];
			},
		};
		return chain;
	}
}

const { redisRef } = vi.hoisted(() => ({
	redisRef: { current: null as FakeRedis | null },
}));

vi.mock("@/lib/redis.server", () => ({
	isRedisConfigured: () => true,
	getRedis: () => redisRef.current,
	getRedisSub: () => redisRef.current,
}));

const { credit } = vi.hoisted(() => ({
	credit: vi.fn(() => ({ onConflictDoNothing: async () => {} })),
}));
vi.mock("@/lib/db", () => ({ db: { insert: () => ({ values: credit }) } }));

import {
	createClueRequest,
	getClueInbox,
	getClueRequest,
	getHelpGivenRecords,
	getPendingClueRequests,
	hasHelpedRequesterForWord,
	likeClue,
	markCluesSeen,
	publishClueResponse,
	resolveClueRequest,
	resolveOwnClueRequestsForWord,
} from "@/lib/clue-request.server";

const DATE_KEY = "2026-06-27";

function createInput() {
	return {
		dateKey: DATE_KEY,
		puzzleId: "puzzle-1",
		wordId: 3,
		wordLength: 5,
		requesterId: "asker-1",
		requesterName: "Anna",
		requesterHasAiClue: false,
	};
}

// Simulates the advertise window lapsing: a poll/snapshot prunes the expired
// pending entry. Delivery must not depend on the pending entry surviving.
function dropPendingEntry(requestId: string) {
	redisRef.current?.store.get(pendingRequestsKey(DATE_KEY))?.delete(requestId);
}

describe("clue request store-and-forward", () => {
	beforeEach(() => {
		redisRef.current = new FakeRedis();
	});

	it("remembers a copied clue across later replies and repeat requests", async () => {
		const request = await createClueRequest(createInput());
		if (!request) throw new Error("Missing request");
		const reply = { request, descriptiveClue: "Plou.", responderName: "Joan" };
		await publishClueResponse({ ...reply, text: "Núvols", responderId: "a" });
		expect((await getPendingClueRequests(DATE_KEY))[0].requesterHasAiClue).toBe(
			false,
		);
		await publishClueResponse({ ...reply, text: "Plou.", responderId: "b" });
		expect(
			JSON.parse(redisRef.current?.published.at(-1)?.message ?? "{}"),
		).toEqual({
			type: "descriptive-clue-received",
			requesterId: request.requesterId,
			wordId: request.wordId,
		});
		await publishClueResponse({ ...reply, text: "Aigua", responderId: "c" });
		expect((await getPendingClueRequests(DATE_KEY))[0].requesterHasAiClue).toBe(
			true,
		);
		dropPendingEntry(request.id);
		expect((await createClueRequest(createInput()))?.requesterHasAiClue).toBe(
			true,
		);
		expect(
			(await createClueRequest({ ...createInput(), requesterId: "other" }))
				?.requesterHasAiClue,
		).toBe(false);
	});

	it.each(["responder-1", "anon:guest"])(
		"binds a heart to the recipient and credits %s at most once",
		async (responderId) => {
			credit.mockClear();
			const request = await createClueRequest(createInput());
			if (!request) throw new Error("Missing request");
			await publishClueResponse({
				request,
				text: "Pista",
				responderId,
				responderName: "Bru",
			});
			const [response] = await getClueInbox(request.requesterId, DATE_KEY);
			const deliveryId = response?.deliveryId;
			if (!deliveryId) throw new Error("Missing delivery");
			expect(await likeClue("another", DATE_KEY, deliveryId)).toBe(false);
			expect(
				await likeClue(request.requesterId, "2026-06-28", deliveryId),
			).toBe(false);
			expect(credit).not.toHaveBeenCalled();
			await resolveClueRequest(DATE_KEY, request);
			expect(await likeClue(request.requesterId, DATE_KEY, deliveryId)).toBe(
				true,
			);
			expect(await likeClue(request.requesterId, DATE_KEY, deliveryId)).toBe(
				true,
			);
			expect(credit).toHaveBeenCalledTimes(
				responderId.startsWith("anon:") ? 0 : 1,
			);
			expect(
				(await getClueInbox(request.requesterId, DATE_KEY))[0]?.liked,
			).toBe(true);
			expect((await getHelpGivenRecords(responderId, DATE_KEY))[0]?.liked).toBe(
				true,
			);
			expect(redisRef.current?.published.at(-1)?.message).toContain(
				'"type":"liked"',
			);
		},
	);

	it("delivers a clue to the asker's inbox after the request stops being advertised", async () => {
		const request = await createClueRequest(createInput());
		expect(request).not.toBeNull();
		if (!request) return;

		// The asker goes offline and their request ages out of the advertised set.
		dropPendingEntry(request.id);

		// A responder answering now must still resolve the request (from the durable
		// record) and land the clue in the asker's inbox for their next connect.
		const loaded = await getClueRequest(DATE_KEY, request.id);
		expect(loaded?.id).toBe(request.id);
		if (!loaded) return;

		await publishClueResponse({
			request: loaded,
			text: "Una peça de roba",
			responderName: "Bru",
			responderId: "responder-1",
		});

		const inbox = await getClueInbox(request.requesterId, DATE_KEY);
		expect(inbox).toHaveLength(1);
		expect(inbox[0]?.wordId).toBe(request.wordId);
		expect(inbox[0]?.text).toBe("Una peça de roba");
		expect(inbox[0]?.responderName).toBe("Bru");
	});

	it("stops delivering once the request is resolved", async () => {
		const request = await createClueRequest(createInput());
		expect(request).not.toBeNull();
		if (!request) return;

		await resolveClueRequest(DATE_KEY, request);

		// A second responder finds nothing to answer — the send is a silent no-op.
		expect(await getClueRequest(DATE_KEY, request.id)).toBeNull();
	});

	it("closes the request when the asker finds the word, even past the advertise window", async () => {
		const request = await createClueRequest(createInput());
		expect(request).not.toBeNull();
		if (!request) return;

		dropPendingEntry(request.id);

		await resolveOwnClueRequestsForWord({
			dateKey: DATE_KEY,
			requesterId: request.requesterId,
			wordId: request.wordId,
		});

		// The durable record is gone, so a late clue won't land for a found word.
		expect(await getClueRequest(DATE_KEY, request.id)).toBeNull();
		expect(
			redisRef.current?.store.get(clueInboxKey(request.requesterId, DATE_KEY)),
		).toBeUndefined();
	});

	it("records help given with its hint and blocks duplicate help for the same asker and word", async () => {
		const request = await createClueRequest(createInput());
		expect(request).not.toBeNull();
		if (!request) return;

		const loaded = await getClueRequest(DATE_KEY, request.id);
		expect(loaded).not.toBeNull();
		if (!loaded) return;

		expect(
			await hasHelpedRequesterForWord({
				responderId: "responder-1",
				dateKey: DATE_KEY,
				requesterId: request.requesterId,
				wordId: request.wordId,
			}),
		).toBe(false);

		await publishClueResponse({
			request: loaded,
			text: "Una peça de roba",
			responderName: "Bru",
			responderId: "responder-1",
		});

		expect(
			await hasHelpedRequesterForWord({
				responderId: "responder-1",
				dateKey: DATE_KEY,
				requesterId: request.requesterId,
				wordId: request.wordId,
			}),
		).toBe(true);

		const helpGiven = await getHelpGivenRecords("responder-1", DATE_KEY);
		expect(helpGiven).toHaveLength(1);
		expect(helpGiven[0]?.requesterName).toBe("Anna");
		// Kept so the responder can offer it again to the next asker.
		expect(helpGiven[0]?.text).toBe("Una peça de roba");

		expect(
			redisRef.current?.store.get(clueHelpGivenKey("responder-1", DATE_KEY)),
		).toBeDefined();
	});

	it("flags inbox clues seen on any device, and treats a newer clue for the word as unseen", async () => {
		const request = await createClueRequest(createInput());
		expect(request).not.toBeNull();
		if (!request) return;

		await publishClueResponse({
			request,
			text: "Una peça de roba",
			responderName: "Bru",
			responderId: "responder-1",
		});
		const [delivered] = await getClueInbox(request.requesterId, DATE_KEY);
		expect(delivered?.seen).toBe(false);
		if (!delivered) return;

		await markCluesSeen(request.requesterId, DATE_KEY, [delivered]);
		const [afterSeen] = await getClueInbox(request.requesterId, DATE_KEY);
		expect(afterSeen?.seen).toBe(true);

		// A second responder's clue for the same word replaces the inbox entry
		// with a new delivery time, so it must notify even though the first did.
		await new Promise((resolve) => setTimeout(resolve, 2));
		await publishClueResponse({
			request,
			text: "Es porta al coll",
			responderName: "Carla",
			responderId: "responder-2",
		});
		const [replaced] = await getClueInbox(request.requesterId, DATE_KEY);
		expect(replaced?.text).toBe("Es porta al coll");
		expect(replaced?.seen).toBe(false);
	});
});
