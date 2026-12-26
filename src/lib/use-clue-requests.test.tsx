import { toast } from "sonner";
// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DailyWordList } from "@/components/daily/daily-word-list";
import type { ClueRequestStreamEvent } from "@/lib/clue-request-types";
import { ClueRequestsProvider, useClueRequests } from "./use-clue-requests";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const DATE_KEY = "2026-06-11";
const USER_ID = "user-1";

// Minimal EventSource stand-in (jsdom has none): records instances so tests can
// push snapshot/message events through the provider's real handlers.
class MockEventSource {
	static instances: MockEventSource[] = [];
	url: string;
	onerror: (() => void) | null = null;
	onopen: (() => void) | null = null;
	private listeners = new Map<string, Set<(event: MessageEvent) => void>>();

	constructor(url: string) {
		this.url = url;
		MockEventSource.instances.push(this);
	}

	addEventListener(
		type: string,
		listener: (event: MessageEvent) => void,
	): void {
		const set = this.listeners.get(type) ?? new Set();
		set.add(listener);
		this.listeners.set(type, set);
	}

	removeEventListener(
		type: string,
		listener: (event: MessageEvent) => void,
	): void {
		this.listeners.get(type)?.delete(listener);
	}

	close(): void {}

	emit(type: string, data: unknown): void {
		const event = { data: JSON.stringify(data) } as MessageEvent;
		for (const listener of this.listeners.get(type) ?? []) {
			listener(event);
		}
	}
}

const CLUE = {
	requestId: "req-1",
	wordId: 3,
	text: "El que tens al teu voltant",
	responderName: "Anna",
	at: "2026-06-11T08:00:00.000Z",
};

function setPageVisibility(state: DocumentVisibilityState): void {
	Object.defineProperty(document, "visibilityState", {
		configurable: true,
		get: () => state,
	});
}

function seenCalls(fetchMock: ReturnType<typeof vi.fn>): unknown[] {
	return fetchMock.mock.calls
		.filter(([url]) => String(url).endsWith("/seen"))
		.map(([, init]) => JSON.parse((init as RequestInit).body as string));
}

type ClueRequestsContext = ReturnType<typeof useClueRequests>;

let captured: ClueRequestsContext | null = null;

function Probe() {
	captured = useClueRequests();
	return null;
}

function context(): ClueRequestsContext {
	if (!captured) {
		throw new Error("context not captured");
	}
	return captured;
}

function renderProvider() {
	return render(
		<ClueRequestsProvider dateKey={DATE_KEY} localUserId={USER_ID}>
			<Probe />
		</ClueRequestsProvider>,
	);
}

function lastEventSource(): MockEventSource {
	const source = MockEventSource.instances.at(-1);
	if (!source) {
		throw new Error("no EventSource was opened");
	}
	return source;
}

function HelpConfirmations() {
	const { helpGivenRecords } = useClueRequests();
	return (
		<DailyWordList
			puzzle={{
				wordSlots: [
					{
						id: 3,
						startRow: 0,
						startCol: 0,
						direction: "horizontal",
						length: 4,
					},
				],
			}}
			guessedWordIds={[3]}
			revealedAnswers={{ 3: "cosa" }}
			cellLetters={new Map()}
			helpGivenRecords={helpGivenRecords}
		/>
	);
}

describe("ClueRequestsProvider snapshot replay", () => {
	beforeEach(() => {
		MockEventSource.instances = [];
		captured = null;
		setPageVisibility("visible");
		vi.stubGlobal("EventSource", MockEventSource);
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({
				ok: true,
				json: async () => ({}),
			})),
		);
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("toasts a live thank-you once, keeping reconnects and hidden tabs quiet", () => {
		vi.mocked(toast).mockClear();
		renderProvider();
		const source = lastEventSource();
		const record = {
			requesterId: "a",
			requesterName: "Marta",
			wordId: 3,
			at: CLUE.at,
			liked: true,
		};
		const event = { type: "liked", record };
		act(() =>
			source.emit("snapshot", { helpGiven: [{ ...record, wordId: 2 }] }),
		);
		expect(toast).not.toHaveBeenCalled();
		act(() => source.emit("message", event));
		expect(toast).toHaveBeenCalledWith(
			"Marta t’ha agraït la pista!",
			expect.objectContaining({ duration: 4000, icon: expect.anything() }),
		);
		act(() => source.emit("message", event));
		act(() => source.emit("snapshot", { helpGiven: [record] }));
		setPageVisibility("hidden");
		act(() =>
			source.emit("message", {
				type: "liked",
				record: { ...record, wordId: 4 },
			}),
		);
		expect(toast).toHaveBeenCalledTimes(1);
		expect(context().helpGivenRecords).toHaveLength(3);
	});

	it("retains hearts across stale snapshots for both sides", async () => {
		renderProvider();
		const source = lastEventSource();
		const clue = { ...CLUE, deliveryId: "delivery-1", seen: true };
		const record = {
			requesterId: "a",
			requesterName: "Anna",
			wordId: 3,
			at: CLUE.at,
		};
		const snapshot = { responses: [clue], helpGiven: [record] };
		act(() => source.emit("snapshot", snapshot));
		await act(async () => context().likeClue(clue));
		expect(fetch).toHaveBeenCalledWith(
			`/api/clue-requests/${DATE_KEY}/like`,
			expect.objectContaining({
				body: JSON.stringify({ deliveryId: clue.deliveryId }),
			}),
		);
		act(() =>
			source.emit("message", {
				type: "liked",
				record: { ...record, liked: true },
			}),
		);
		act(() => source.emit("snapshot", snapshot));
		expect(context().receivedClues[3]?.liked).toBe(true);
		expect(context().helpGivenRecords).toEqual([{ ...record, liked: true }]);
	});

	it("server-renders saved help confirmations before the stream connects", () => {
		const helped = {
			requesterId: "asker-1",
			requesterName: "Anna",
			wordId: 3,
			text: "El que tens al teu voltant",
			at: "2026-06-11T08:00:00.000Z",
		};
		const view = (
			<ClueRequestsProvider
				dateKey={DATE_KEY}
				localUserId={USER_ID}
				initialHelpGiven={[helped]}
			>
				<HelpConfirmations />
				<Probe />
			</ClueRequestsProvider>
		);

		expect(renderToStaticMarkup(view)).toContain("Has ajudat Anna");
		expect(MockEventSource.instances).toHaveLength(0);

		render(view);
		expect(context().helpGivenRecords).toEqual([helped]);
		const next = { ...helped, requesterId: "asker-2", requesterName: "Pau" };
		act(() => {
			lastEventSource().emit("snapshot", { helpGiven: [helped, next] });
		});
		expect(context().helpGivenRecords).toEqual([helped, next]);
	});

	it("renders replayed clues already seen on another device without re-notifying", () => {
		renderProvider();

		const events: ClueRequestStreamEvent[] = [];
		act(() => {
			context().subscribe((event) => events.push(event));
		});
		act(() => {
			lastEventSource().emit("snapshot", {
				dateKey: DATE_KEY,
				requests: [],
				responses: [{ ...CLUE, seen: true }],
			});
		});

		// The clue must still render under the word...
		expect(context().receivedClues[3]?.text).toBe("El que tens al teu voltant");
		// ...without a duplicate toast.
		expect(events).toHaveLength(0);
	});

	it("notifies an unseen replayed clue once and reports it as seen", () => {
		const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
		vi.stubGlobal("fetch", fetchMock);
		renderProvider();

		const events: ClueRequestStreamEvent[] = [];
		act(() => {
			context().subscribe((event) => events.push(event));
		});
		act(() => {
			lastEventSource().emit("snapshot", {
				dateKey: DATE_KEY,
				requests: [],
				responses: [{ ...CLUE, seen: false }],
			});
		});
		// A reconnect replays it again before the server has recorded the ack.
		act(() => {
			lastEventSource().emit("snapshot", {
				dateKey: DATE_KEY,
				requests: [],
				responses: [{ ...CLUE, seen: false }],
			});
		});

		expect(events).toHaveLength(1);
		expect(seenCalls(fetchMock)).toEqual([
			{ clues: [{ wordId: CLUE.wordId, at: CLUE.at }] },
		]);
	});

	it("holds notifications while the tab is hidden and skips ones seen elsewhere meanwhile", async () => {
		const second = { ...CLUE, requestId: "req-2", wordId: 4 };
		// By the time the player returns, another device has shown the first clue.
		const fetchMock = vi.fn(async () => ({
			ok: true,
			json: async () => ({
				requests: [],
				responses: [
					{ ...CLUE, seen: true },
					{ ...second, seen: false },
				],
			}),
		}));
		vi.stubGlobal("fetch", fetchMock);
		setPageVisibility("hidden");
		renderProvider();

		const events: ClueRequestStreamEvent[] = [];
		act(() => {
			context().subscribe((event) => events.push(event));
		});
		act(() => {
			lastEventSource().emit("message", { type: "response", response: CLUE });
			lastEventSource().emit("message", { type: "response", response: second });
		});

		expect(context().receivedClues[3]?.text).toBe(CLUE.text);
		expect(events).toHaveLength(0);
		expect(seenCalls(fetchMock)).toHaveLength(0);

		setPageVisibility("visible");
		await act(async () => {
			document.dispatchEvent(new Event("visibilitychange"));
			await Promise.resolve();
		});

		expect(events).toEqual([
			{ type: "response", response: { ...second, seen: false } },
		]);
		expect(seenCalls(fetchMock)).toEqual([
			{ clues: [{ wordId: second.wordId, at: second.at }] },
		]);
	});

	it("updates only the matching open request when another player copies the clue", () => {
		renderProvider();
		const source = lastEventSource();
		act(() => {
			context().publishSolvedWordIds([5, 6]);
			for (const [id, requesterId, wordId] of [
				["a", "marta", 5],
				["b", "marta", 6],
				["c", "joan", 5],
			]) {
				source.emit("message", {
					type: "request",
					request: { id, requesterId, wordId, requesterHasAiClue: false },
				});
			}
			source.emit("message", {
				type: "descriptive-clue-received",
				requesterId: "marta",
				wordId: 5,
			});
		});
		expect(context().incomingRequests.map((r) => r.requesterHasAiClue)).toEqual(
			[true, false, false],
		);
	});

	it("restores own pending help requests from the snapshot", () => {
		renderProvider();

		act(() => {
			lastEventSource().emit("snapshot", {
				dateKey: DATE_KEY,
				requests: [],
				ownRequests: [
					{
						id: "req-2",
						dateKey: DATE_KEY,
						puzzleId: "puzzle-1",
						wordId: 5,
						wordLength: 4,
						requesterId: USER_ID,
						requesterName: "Jo",
						createdAt: "2026-06-11T08:00:00.000Z",
						requesterHasAiClue: false,
					},
				],
				responses: [],
			});
		});

		expect(context().requestedHelpWordIds).toContain(5);
	});

	it("restores help already given from the snapshot, under StrictMode too", () => {
		render(
			<StrictMode>
				<ClueRequestsProvider dateKey={DATE_KEY} localUserId={USER_ID}>
					<Probe />
				</ClueRequestsProvider>
			</StrictMode>,
		);
		const helped = {
			requesterId: "marta",
			wordId: 5,
			requesterName: "Marta",
			at: "2026-06-11T08:00:00.000Z",
			text: "Hi puja un genet",
		};

		// The snapshot sets several pieces of state at once, so React applies
		// these updates during render, where StrictMode runs each updater twice.
		act(() => {
			lastEventSource().emit("snapshot", {
				dateKey: DATE_KEY,
				requests: [],
				responses: [],
				helpGiven: [helped],
			});
		});

		expect(context().helpGivenRecords).toEqual([helped]);
	});

	it("keeps the waiting state when the server reports a duplicate request", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({
				ok: true,
				json: async () => ({ created: false, reason: "duplicate" }),
			})),
		);
		renderProvider();

		let result = false;
		await act(async () => {
			result = await context().requestClue(7);
		});

		expect(result).toBe(true);
		expect(context().requestedHelpWordIds).toContain(7);
	});

	it("recovers a request whose live event was missed via the inbox poll", async () => {
		const request = {
			id: "req-9",
			dateKey: DATE_KEY,
			puzzleId: "puzzle-1",
			wordId: 2,
			wordLength: 4,
			requesterId: "user-2",
			requesterName: "Bru",
			createdAt: "2026-06-11T08:00:00.000Z",
			requesterHasAiClue: false,
		};
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({
				ok: true,
				json: async () => ({ requests: [request], responses: [] }),
			})),
		);
		vi.useFakeTimers();
		renderProvider();
		// The responder has found this word, so the recovered request is actionable.
		act(() => {
			context().publishSolvedWordIds([2]);
		});

		// No live "request" event arrives; the 8s inbox poll must surface it anyway.
		expect(context().incomingRequests).toHaveLength(0);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(8000);
		});

		expect(context().incomingRequests.map((r) => r.id)).toContain("req-9");
	});

	it("drops a resolved request whose live event was missed via the inbox poll", async () => {
		const request = {
			id: "req-9",
			dateKey: DATE_KEY,
			puzzleId: "puzzle-1",
			wordId: 2,
			wordLength: 4,
			requesterId: "user-2",
			requesterName: "Bru",
			createdAt: "2026-06-11T08:00:00.000Z",
			requesterHasAiClue: false,
		};
		// First poll surfaces the request, second poll no longer lists it (resolved).
		let polls = 0;
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				polls += 1;
				return {
					ok: true,
					json: async () => ({
						requests: polls === 1 ? [request] : [],
						responses: [],
					}),
				};
			}),
		);
		vi.useFakeTimers();
		renderProvider();
		act(() => {
			context().publishSolvedWordIds([2]);
		});

		await act(async () => {
			await vi.advanceTimersByTimeAsync(8000);
		});
		expect(context().incomingRequests.map((r) => r.id)).toContain("req-9");

		await act(async () => {
			await vi.advanceTimersByTimeAsync(8000);
		});
		expect(context().incomingRequests).toHaveLength(0);
	});

	it("rolls back the waiting state when the request fails", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({
				ok: false,
				json: async () => ({}),
			})),
		);
		renderProvider();

		let result = true;
		await act(async () => {
			result = await context().requestClue(7);
		});

		expect(result).toBe(false);
		expect(context().requestedHelpWordIds).not.toContain(7);
	});
});
