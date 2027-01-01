// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LeaderboardEntry } from "@/lib/leaderboard-types";
import { decodeRevealedAnswers } from "@/lib/puzzle-client";
import { getSortedAnonymousHistoryEntries } from "@/lib/puzzle-local";
import type { HistorySummaryEntry, SessionUser } from "@/lib/puzzle-types";
import { LeaderboardProvider } from "@/lib/use-leaderboard";
import { Daily } from "./daily";

const progressState = vi.hoisted(() => {
	const guessedWordIds: number[] = [];
	const clueWordIds: number[] = [];
	return {
		guessedWordIds,
		clueWordIds,
		pendingEventCount: 0,
		guessCount: 0,
		shuffledLetters: ["c", "o", "s", "a"],
	};
});

const sessionState = vi.hoisted(
	(): {
		activeUser: SessionUser;
		sessionConfirmed: boolean;
		session: { isPending: boolean };
	} => ({
		activeUser: null,
		sessionConfirmed: true,
		session: { isPending: false },
	}),
);

const {
	getWordCluesMock,
	resolveGuessMock,
	applyLocalEventMock,
	hasSeenHowToPlayMock,
	markHowToPlaySeenMock,
	openSignInMock,
} = vi.hoisted(() => ({
	getWordCluesMock: vi.fn(),
	resolveGuessMock: vi.fn(),
	applyLocalEventMock: vi.fn(),
	hasSeenHowToPlayMock: vi.fn(() => true),
	markHowToPlaySeenMock: vi.fn(),
	openSignInMock: vi.fn(),
}));

vi.mock("@/lib/puzzle-client", async () => {
	const actual = await vi.importActual<typeof import("@/lib/puzzle-client")>(
		"@/lib/puzzle-client",
	);

	return {
		...actual,
		decodeHintLetters: vi.fn().mockResolvedValue({}),
		decodeRevealedAnswers: vi.fn().mockResolvedValue({}),
		resolveGuess: resolveGuessMock,
	};
});

vi.mock("@/lib/puzzle-server-fns", () => ({
	getWordClues: getWordCluesMock,
}));

vi.mock("@/lib/puzzle-local", async () => ({
	...(await vi.importActual<typeof import("@/lib/puzzle-local")>(
		"@/lib/puzzle-local",
	)),
	getDeviceId: vi.fn(() => "device-1"),
	getSortedAnonymousHistoryEntries: vi.fn(() => []),
	hasSeenHowToPlay: hasSeenHowToPlayMock,
	markHowToPlaySeen: markHowToPlaySeenMock,
}));

vi.mock("@/components/sign-in/sign-in-store", () => ({
	openSignIn: openSignInMock,
}));

vi.mock("@/lib/use-active-session-user", () => ({
	useActiveSessionUser: vi.fn(() => sessionState),
}));

vi.mock("./use-daily-progress", () => ({
	useDailyProgress: vi.fn(() => ({
		applyLocalEvent: applyLocalEventMock,
		pendingEventCount: progressState.pendingEventCount,
		isReady: true,
		derivedProgress: {
			puzzleId: "puzzle-1",
			guessHashes: [],
			guessedWordIds: progressState.guessedWordIds,
			revealedWordTokens: {},
			hintedCells: [],
			clueWordIds: progressState.clueWordIds,
			hintsUsed: 0,
			guessCount: progressState.guessCount,
			bonusWordsFound: 0,
			shuffledLetters: progressState.shuffledLetters,
			completedAt: null,
			lastSyncedAt: null,
		},
	})),
}));

vi.mock("@/components/puzzle/puzzle-grid", () => ({
	PuzzleGrid: vi.fn(() => <div data-testid="daily-grid" />),
}));

vi.mock("./share-progress", () => ({
	shareProgress: vi.fn(),
}));

vi.mock("@/components/puzzle/puzzle-confetti", () => ({
	PuzzleConfetti: vi.fn(() => null),
}));

function installMatchMediaMock(
	matches = false,
	finePointer = false,
	standalone = false,
) {
	Object.defineProperty(window, "matchMedia", {
		writable: true,
		value: vi.fn().mockImplementation((query: string) => ({
			matches:
				query === "(display-mode: standalone)"
					? standalone
					: query === "(prefers-reduced-motion: reduce)"
						? matches
						: query === "(pointer: fine)" && finePointer,
			media: query,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn(),
			onchange: null,
		})),
	});
}

function installLocalStorageMock(
	initial: Record<string, string> = { "paraules-welcome-seen-v1": "1" },
) {
	const store = new Map<string, string>(Object.entries(initial));
	Object.defineProperty(window, "localStorage", {
		configurable: true,
		value: {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => {
				store.set(key, value);
			},
			removeItem: (key: string) => {
				store.delete(key);
			},
			clear: () => {
				store.clear();
			},
		},
	});
}

// jsdom has no ResizeObserver, and the keypad reports its height through one so
// the board above it can claim the room it leaves.
function installResizeObserverMock() {
	Object.defineProperty(window, "ResizeObserver", {
		configurable: true,
		writable: true,
		value: class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	});
}

function installVibrateMock() {
	Object.defineProperty(window.navigator, "vibrate", {
		configurable: true,
		value: vi.fn(),
	});

	return window.navigator.vibrate as unknown as ReturnType<typeof vi.fn>;
}

const dailyDataState = vi.hoisted(
	(): {
		dateKey: string;
		historyEntries: HistorySummaryEntry[] | null;
	} => ({ dateKey: "2026-04-11", historyEntries: null }),
);

const queryClient = new QueryClient({
	defaultOptions: { queries: { retry: false } },
});

function dailyView() {
	return (
		<QueryClientProvider client={queryClient}>
			<Daily
				initialData={{
					historyEntries: dailyDataState.historyEntries,
					puzzle: {
						id: "puzzle-1",
						dateKey: dailyDataState.dateKey,
						seed: 260411,
						algorithmVersion: "1",
						rows: 1,
						cols: 4,
						gridMask: [
							[
								{ wordIds: [0] },
								{ wordIds: [0] },
								{ wordIds: [0] },
								{ wordIds: [0] },
							],
						],
						letters: progressState.shuffledLetters,
						initialShuffledLetters: progressState.shuffledLetters,
						validNormalizedGuesses: ["cosa", "saco"],
						wordSlots: [
							{
								id: 0,
								startRow: 0,
								startCol: 0,
								direction: "horizontal",
								length: 4,
								slotSalt: "slot-0",
								answerHash: "hash-0",
								answerCapsule: "capsule-0",
							},
						],
						hintCapsules: [
							{
								cellKey: "0,0",
								hintSalt: "hint-salt",
								hintCapsule: "hint-capsule",
							},
						],
					},
					progress: null,
					initialFrame: null,
					initialClues: {},
					rolloverAt: new Date(Date.now() + 86_400_000).toISOString(),
					sessionUser: null,
				}}
			/>
		</QueryClientProvider>
	);
}

function playedEntry(dateKey: string): HistorySummaryEntry {
	return {
		dateKey,
		seed: null,
		totalWords: 8,
		guessedWords: 3,
		guessCount: 4,
		hintsUsed: 0,
		completed: false,
		lastUpdated: `${dateKey}T12:00:00Z`,
	};
}

function renderDaily(
	view = dailyView(),
	history = createMemoryHistory({ initialEntries: ["/"] }),
) {
	const router = createRouter({
		routeTree: createRootRoute(),
		history,
	});
	history.subscribe(() => void router.load());
	return render(view, {
		wrapper: ({ children }) => (
			<RouterContextProvider router={router}>{children}</RouterContextProvider>
		),
	});
}

async function submitCurrentGuess() {
	for (const letter of ["C", "O", "S", "A"]) {
		fireEvent.pointerDown(screen.getByRole("button", { name: letter }), {
			button: 0,
			pointerType: "touch",
		});
		fireEvent.pointerUp(screen.getByRole("button", { name: letter }), {
			button: 0,
			pointerType: "touch",
		});
	}

	fireEvent.pointerDown(screen.getByRole("button", { name: "Comprovar" }), {
		button: 0,
		pointerType: "touch",
	});
	fireEvent.pointerUp(screen.getByRole("button", { name: "Comprovar" }), {
		button: 0,
		pointerType: "touch",
	});

	await waitFor(() => {
		expect(resolveGuessMock).toHaveBeenCalledTimes(1);
	});
}

describe("Daily submit feedback", () => {
	beforeEach(() => {
		installLocalStorageMock();
		dailyDataState.dateKey = "2026-04-11";
		dailyDataState.historyEntries = null;
		progressState.shuffledLetters = ["c", "o", "s", "a"];
		sessionState.activeUser = null;
		progressState.guessCount = 0;
		vi.mocked(getSortedAnonymousHistoryEntries).mockReturnValue([]);
		progressState.guessedWordIds = [];
		progressState.clueWordIds = [];
		progressState.pendingEventCount = 0;
		getWordCluesMock.mockReset();
		getWordCluesMock.mockResolvedValue({ kind: "ok", clues: {} });
		resolveGuessMock.mockReset();
		applyLocalEventMock.mockReset();
		hasSeenHowToPlayMock.mockReset();
		hasSeenHowToPlayMock.mockReturnValue(true);
		markHowToPlaySeenMock.mockReset();
		openSignInMock.mockReset();
		installMatchMediaMock(false);
		installResizeObserverMock();
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		queryClient.clear();
		vi.mocked(decodeRevealedAnswers).mockResolvedValue({});
	});

	it("server-renders the game layout with disabled keys and no progress count", () => {
		const html = renderToString(
			<RouterContextProvider
				router={createRouter({
					routeTree: createRootRoute(),
					history: createMemoryHistory({ initialEntries: ["/"] }),
				})}
			>
				{dailyView()}
			</RouterContextProvider>,
		);
		const page = new DOMParser().parseFromString(html, "text/html");

		expect(page.querySelector('[data-testid="daily-grid"]')).toBeTruthy();
		expect(
			page.querySelector('fieldset[disabled] [data-slot="letter-key"]'),
		).toBeTruthy();
		expect(page.querySelector('[role="progressbar"]')).toBeNull();
	});

	it("shows a simplified result immediately after solving the last word", async () => {
		resolveGuessMock.mockResolvedValue({
			kind: "new_word",
			isRepeatGuess: false,
			displayWord: "cosa",
			guessHash: "guess-cosa",
			normalizedGuess: "cosa",
			matchedSlotId: 0,
			unlockToken: "unlock-0",
		});
		const { rerender } = renderDaily();
		await submitCurrentGuess();
		await waitFor(() => expect(applyLocalEventMock).toHaveBeenCalled());

		progressState.guessedWordIds = [0];
		rerender(dailyView());

		const result = await screen.findByRole(
			"region",
			{
				name: "Resultat del joc",
			},
			{ timeout: 2500 },
		);
		expect(
			within(result).getByRole("heading", { name: "Joc completat!" }),
		).toBeTruthy();
		expect.soft(within(result).queryByText("Felicitats!")).toBeNull();
		expect.soft(within(result).queryByText(/Ratxa de/)).toBeNull();
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});

	it("shows the streak and attempt counts in the completed game header", async () => {
		sessionState.activeUser = {
			id: "parent",
			name: "Parent",
			email: "parent@example.com",
		};
		dailyDataState.historyEntries = ["2026-04-09", "2026-04-10"].map(
			(dateKey) => ({
				...playedEntry(dateKey),
				completed: true,
				guessedWords: 8,
			}),
		);
		progressState.guessedWordIds = [0];
		progressState.guessCount = 1;
		vi.mocked(decodeRevealedAnswers).mockResolvedValue({ 0: "cosa" });
		renderDaily();
		const result = within(
			await screen.findByRole("region", { name: "Resultat del joc" }),
		);
		expect(result.getByText("Ratxa de 3 dies")).toBeTruthy();
		expect(result.getByText("1 intent · 0 pistes")).toBeTruthy();
		expect(result.getByRole("button", { name: "Estadístiques" })).toBeTruthy();
	});

	it("shows found words on the page when reopening a completed game without a dialog", async () => {
		progressState.guessedWordIds = [0];
		vi.mocked(decodeRevealedAnswers).mockResolvedValue({ 0: "cosa" });
		renderDaily();

		const result = await screen.findByRole("region", {
			name: "Resultat del joc",
		});
		expect(
			within(result).getByRole("heading", { name: "Joc completat!" }),
		).toBeTruthy();
		expect(within(result).queryByText("1 paraula trobada")).toBeNull();
		expect(within(result).queryByText("Felicitats!")).toBeNull();
		const words = await screen.findByRole("region", {
			name: "Paraules trobades",
		});
		expect(await within(words).findByText("COSA")).toBeTruthy();
		expect(within(words).queryByRole("heading")).toBeNull();
		expect(
			screen.getByTestId("daily-grid").compareDocumentPosition(words) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(screen.queryByRole("alertdialog")).toBeNull();
		const stats = within(result).getByRole("button", {
			name: "Estadístiques",
		});
		fireEvent.click(stats);
		const dialog = await screen.findByRole("alertdialog", {
			name: "Estadístiques",
		});
		fireEvent.click(within(dialog).getByText("Estadístiques"));
		expect(screen.getByRole("alertdialog")).toBe(dialog);
		const backdrop = document.querySelector(
			'[data-slot="alert-dialog-overlay"]',
		);
		if (!backdrop) throw new Error("Missing stats backdrop");
		fireEvent.click(backdrop);
		await waitFor(() => expect(document.activeElement).toBe(stats));
		fireEvent.click(stats);
		const close = await screen.findByRole("button", { name: "Tancar" });
		fireEvent.click(close);
		await waitFor(() => expect(document.activeElement).toBe(stats));
	});

	it("keeps the previous chart visible and animates new counts when stats refresh", async ({
		onTestFinished,
	}) => {
		const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
		onTestFinished(() => focus.mockRestore());
		const streams: EventTarget[] = [];
		vi.stubGlobal(
			"EventSource",
			class extends EventTarget {
				constructor(url: string) {
					super();
					expect(url).toBe("/api/leaderboard/2026-04-11/stream?refresh=1");
					streams.push(this);
				}

				close() {}
			},
		);
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => Response.json({ self: null, moderator: null })),
		);
		progressState.guessedWordIds = [0];
		const dateKey = dailyDataState.dateKey;
		const finisher: LeaderboardEntry = {
			participantId: "anon:finished",
			kind: "anon",
			name: "Player 1",
			image: null,
			wordsFound: 15,
			totalWords: 15,
			clueCount: 0,
			tryCount: 18,
			completedAt: `${dateKey}T12:00:00Z`,
			updatedAt: `${dateKey}T12:00:00Z`,
		};
		progressState.guessCount = finisher.tryCount;
		const stillPlaying: LeaderboardEntry[] = Array.from(
			{ length: 5 },
			(_, index) => ({
				...finisher,
				participantId: `anon:playing-${index}`,
				name: `Player ${index + 2}`,
				wordsFound: 12,
				tryCount: 28,
				completedAt: null,
			}),
		);
		function sendSnapshot(entries: LeaderboardEntry[]) {
			const stream = streams.at(-1);
			if (!stream) throw new Error("Missing leaderboard stream");
			act(() => {
				stream.dispatchEvent(
					new MessageEvent("snapshot", {
						data: JSON.stringify({ dateKey, entries }),
					}),
				);
			});
		}

		renderDaily(
			<LeaderboardProvider
				dateKey={dateKey}
				localParticipantId={finisher.participantId}
			>
				{dailyView()}
			</LeaderboardProvider>,
		);
		sendSnapshot([finisher]);
		const stats = await screen.findByRole("button", {
			name: "Estadístiques",
		});
		fireEvent.click(stats);
		const dialog = within(
			await screen.findByRole("alertdialog", { name: "Estadístiques" }),
		);
		const visibleCount = { selector: '[aria-hidden="true"]' };
		expect(streams).toHaveLength(2);
		expect(dialog.queryByText("Carregant les estadístiques…")).toBeNull();
		expect(
			dialog.getByText("1 jugador · 1 ha acabat", visibleCount),
		).toBeTruthy();

		vi.useFakeTimers({
			toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
		});
		sendSnapshot([finisher, ...stillPlaying]);
		expect(
			dialog.getByText("1 jugador · 1 ha acabat", visibleCount),
		).toBeTruthy();
		expect(
			dialog.getByRole("img", { name: /25-34 intents: 5 encara juguen/ }),
		).toBeTruthy();
		act(() => {
			vi.advanceTimersByTime(64);
		});
		expect(
			dialog.getByText(/[2-5] jugadors · 1 ha acabat/, visibleCount),
		).toBeTruthy();
		act(() => {
			vi.advanceTimersByTime(300);
		});
		expect(
			dialog.getByText("6 jugadors · 1 ha acabat", visibleCount),
		).toBeTruthy();
		vi.useRealTimers();
		fireEvent.click(dialog.getByRole("button", { name: "Tancar" }));
		fireEvent.click(stats);
		expect(streams).toHaveLength(3);
		expect(
			screen.getByText("6 jugadors · 1 ha acabat", visibleCount),
		).toBeTruthy();

		installMatchMediaMock(true);
		sendSnapshot([finisher]);
		expect(
			screen.getByText("1 jugador · 1 ha acabat", visibleCount),
		).toBeTruthy();
	});

	it("keeps loaded clues through unrelated progress syncs", async () => {
		const clue = "Una pista ja carregada.";
		progressState.guessedWordIds = [0];
		getWordCluesMock.mockResolvedValue({ kind: "ok", clues: { 0: clue } });
		const { rerender } = renderDaily();
		expect(await screen.findByText(clue)).toBeTruthy();
		const initialRequests = getWordCluesMock.mock.calls.length;

		progressState.pendingEventCount = 1;
		rerender(dailyView());
		progressState.pendingEventCount = 0;
		rerender(dailyView());

		expect(getWordCluesMock).toHaveBeenCalledTimes(initialRequests);
		expect(screen.getByText(clue)).toBeTruthy();
	});

	it("shares one lookup between requested and solved clues", async () => {
		progressState.guessedWordIds = [0];
		progressState.clueWordIds = [0];
		getWordCluesMock.mockResolvedValue({
			kind: "ok",
			clues: { 0: "Una pista compartida." },
		});
		renderDaily();
		await waitFor(() => expect(getWordCluesMock).toHaveBeenCalled());
		expect(getWordCluesMock).toHaveBeenCalledTimes(1);
	});

	it("reveals a fallback letter while rate limited without retrying early", async () => {
		vi.useFakeTimers();
		try {
			progressState.clueWordIds = [0];
			getWordCluesMock.mockResolvedValue({
				kind: "rate_limited",
				retryAfterSeconds: 60,
			});
			const { rerender } = renderDaily();
			await act(async () => {
				await vi.advanceTimersByTimeAsync(4_000);
			});
			progressState.pendingEventCount = 1;
			rerender(dailyView());
			progressState.pendingEventCount = 0;
			rerender(dailyView());
			await act(async () => {
				await vi.advanceTimersByTimeAsync(4_000);
			});
			expect(applyLocalEventMock).toHaveBeenCalledWith(
				expect.objectContaining({
					type: "text_hint_fallback",
					payload: expect.objectContaining({ wordId: 0 }),
				}),
			);
			expect(getWordCluesMock).toHaveBeenCalledTimes(1);
		} finally {
			cleanup();
			vi.useRealTimers();
		}
	});

	it("shows a found word's clue when its guess finishes syncing", async () => {
		const clue = "Allò que existeix o que hom concep com a existent.";
		getWordCluesMock.mockResolvedValue({ kind: "ok", clues: { 0: clue } });
		const { rerender } = renderDaily();

		progressState.guessedWordIds = [0];
		progressState.pendingEventCount = 1;
		rerender(dailyView());
		expect(getWordCluesMock).not.toHaveBeenCalled();
		expect(screen.queryByText(clue)).toBeNull();

		progressState.pendingEventCount = 0;
		rerender(dailyView());

		expect(await screen.findByText(clue)).toBeTruthy();
	});

	it.each([
		["new_word", "Paraula trobada"],
		["already_found", "Ja l’has trobada"],
		["valid_but_not_in_puzzle", "Paraula extra"],
		["not_in_dictionary", "No és al diccionari"],
	] as const)(
		"shows %s feedback with the correct label and clears the input",
		async (kind, expectedLabel) => {
			resolveGuessMock.mockResolvedValue({
				kind,
				isRepeatGuess: false,
				displayWord: kind === "new_word" ? "cosa" : null,
				guessHash: `guess-${kind}`,
				normalizedGuess: "cosa",
				matchedSlotId:
					kind === "new_word" || kind === "already_found" ? 0 : null,
				unlockToken: kind === "new_word" ? "unlock-0" : null,
			});

			renderDaily();
			await submitCurrentGuess();

			const feedback = await waitFor(() => {
				const nextFeedback = document.querySelector(
					'[data-slot="submit-feedback"]',
				);
				expect(nextFeedback).not.toBeNull();
				return nextFeedback as HTMLElement;
			});

			expect(feedback.getAttribute("data-feedback-kind")).toBe(kind);
			expect(feedback.textContent).toContain(expectedLabel);
			expect(feedback.querySelector(".sr-only")?.textContent).toContain(
				expectedLabel,
			);
			expect(Boolean(feedback.querySelector("svg"))).toBe(kind === "new_word");
			expect(feedback.textContent).toContain("Cosa");
			expect(
				screen.getByRole<HTMLInputElement>("textbox", { name: "Paraula" })
					.value,
			).toBe("");
		},
	);

	it.each([
		["already_found", "Ja l’has trobada"],
		["not_in_dictionary", "No és al diccionari"],
	] as const)(
		"shows %s feedback on repeated submit and does not apply a duplicate event",
		async (kind, expectedLabel) => {
			resolveGuessMock.mockResolvedValue({
				kind,
				isRepeatGuess: true,
				displayWord: null,
				guessHash: `guess-${kind}`,
				normalizedGuess: "cosa",
				matchedSlotId: null,
				unlockToken: null,
			});

			renderDaily();
			await submitCurrentGuess();

			const feedback = await waitFor(() => {
				const nextFeedback = document.querySelector(
					'[data-slot="submit-feedback"]',
				);
				expect(nextFeedback).not.toBeNull();
				return nextFeedback as HTMLElement;
			});

			expect(feedback.getAttribute("data-feedback-kind")).toBe(kind);
			expect(feedback.textContent).toContain(expectedLabel);
			expect(applyLocalEventMock).not.toHaveBeenCalled();
		},
	);

	it("disables the feedback animation path when reduced motion is preferred", async () => {
		installMatchMediaMock(true);
		resolveGuessMock.mockResolvedValue({
			kind: "new_word",
			isRepeatGuess: false,
			displayWord: "cosa",
			guessHash: "guess-new-word",
			normalizedGuess: "cosa",
			matchedSlotId: 0,
			unlockToken: "unlock-0",
		});

		renderDaily();
		await submitCurrentGuess();

		const feedback = await waitFor(() => {
			const nextFeedback = document.querySelector(
				'[data-slot="submit-feedback"]',
			);
			expect(nextFeedback).not.toBeNull();
			return nextFeedback as HTMLElement;
		});

		expect(feedback.getAttribute("data-reduced-motion")).toBe("true");
		expect(feedback.className).toContain(
			"daily-submit-feedback-reduced-motion",
		);
	});

	it("dismisses stats on Back and restores them on Forward", async () => {
		installLocalStorageMock({});
		progressState.guessedWordIds = [0];
		vi.mocked(decodeRevealedAnswers).mockResolvedValue({ 0: "cosa" });
		const history = createMemoryHistory({ initialEntries: ["/"] });
		renderDaily(dailyView(), history);
		fireEvent.click(
			await screen.findByRole("button", { name: "Estadístiques" }),
		);
		await screen.findByRole("alertdialog");
		await act(async () => history.back());
		expect(screen.queryByRole("alertdialog")).toBeNull();
		await act(async () => history.forward());
		await screen.findByRole("alertdialog");
		fireEvent.click(screen.getByRole("button", { name: "Tancar" }));
		await waitFor(() => expect(history.canGoBack()).toBe(false));
	});

	it("leaves the first visit unobstructed and opens the tutorial from its button", async () => {
		hasSeenHowToPlayMock.mockReturnValue(false);
		installLocalStorageMock({});
		const history = createMemoryHistory({ initialEntries: ["/"] });
		renderDaily(dailyView(), history);

		await screen.findByRole("progressbar", { name: "Paraules trobades" });
		expect(history.canGoBack()).toBe(false);
		expect(
			screen.queryByRole("alertdialog", { name: "Desa el teu progrés" }),
		).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Com s'hi juga" }));
		expect(history.location.hash).toBe("#com-shi-juga");
		expect(markHowToPlaySeenMock).not.toHaveBeenCalled();
	});

	it.each([
		{ finePointer: true, expected: "COSA" },
		{ finePointer: false, expected: "CAOS" },
	])(
		"edits the guess with fine pointer = $finePointer",
		async ({ finePointer, expected }) => {
			installMatchMediaMock(false, finePointer);
			renderDaily();
			const guess = await screen.findByRole<HTMLInputElement>("textbox", {
				name: "Paraula",
			});
			fireEvent.input(guess, { target: { value: "COS" } });
			guess.setSelectionRange(1, 1);
			fireEvent(
				guess,
				new InputEvent("beforeinput", {
					bubbles: true,
					inputType: "insertText",
					data: "A",
				}),
			);
			// jsdom needs the browser's default insertion simulated explicitly.
			guess.setRangeText(
				"A",
				guess.selectionStart ?? 0,
				guess.selectionEnd ?? 0,
				"end",
			);
			fireEvent.input(guess);
			expect(guess.value).toBe(expected);
		},
	);

	it("accepts a composed cedilla and filters letters outside today's puzzle", async () => {
		progressState.shuffledLetters = ["c", "o", "s", "a", "ç"];
		resolveGuessMock.mockResolvedValue({
			kind: "not_in_dictionary",
			isRepeatGuess: true,
		});
		renderDaily();
		const guess = await screen.findByRole<HTMLInputElement>("textbox", {
			name: "Paraula",
		});
		await waitFor(() => expect(document.activeElement).toBe(guess));

		guess.blur();
		expect(fireEvent.keyDown(document.body, { key: "Dead" })).toBe(true);
		expect(document.activeElement).toBe(guess);
		fireEvent.compositionStart(guess);
		fireEvent.input(guess, { target: { value: "\u00b4" }, isComposing: true });
		expect(guess.value).toBe("\u00b4");
		fireEvent.input(guess, { target: { value: "C\u0327" }, isComposing: true });
		fireEvent.compositionEnd(guess, { data: "C\u0327" });
		expect(guess.value).toBe("Ç");

		fireEvent.input(guess, { target: { value: "Çzàs1o" } });
		expect(guess.value).toBe("ÇASO");
		fireEvent.keyDown(guess, { key: "Enter", isComposing: true });
		expect(resolveGuessMock).not.toHaveBeenCalled();
		fireEvent.keyDown(guess, { key: "Enter" });
		expect(resolveGuessMock).toHaveBeenCalledWith(
			expect.objectContaining({ guess: "çaso" }),
		);
		await waitFor(() => expect(guess.value).toBe(""));
	});

	it("ignores live puzzle keyboard input while the tutorial is open", async () => {
		hasSeenHowToPlayMock.mockReturnValue(false);
		installLocalStorageMock({});
		renderDaily();
		fireEvent.click(
			await screen.findByRole("button", { name: "Com s'hi juga" }),
		);
		for (const key of "casa") fireEvent.keyDown(window, { key });
		fireEvent.keyDown(window, { key: "Enter" });
		expect(resolveGuessMock).not.toHaveBeenCalled();
		expect(applyLocalEventMock).not.toHaveBeenCalled();
	});

	it("does not auto-open the how-to-play dialog on subsequent visits", async () => {
		hasSeenHowToPlayMock.mockReturnValueOnce(true);

		const history = createMemoryHistory({ initialEntries: ["/"] });
		renderDaily(dailyView(), history);

		expect(history.canGoBack()).toBe(false);
		expect(markHowToPlaySeenMock).not.toHaveBeenCalled();
	});

	it("keeps a returning guest's puzzle unobstructed", async () => {
		installLocalStorageMock({});
		vi.mocked(getSortedAnonymousHistoryEntries).mockReturnValue([
			playedEntry("2026-04-10"),
		]);
		renderDaily();
		await screen.findByTestId("daily-grid");
		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(screen.queryByText("No perdis la teva ratxa")).toBeNull();
	});

	it.each(["Ara no", "Entrar"])(
		"offers to save the first win once and handles %s",
		async (action) => {
			installLocalStorageMock({});
			progressState.guessedWordIds = [0];
			vi.mocked(decodeRevealedAnswers).mockResolvedValue({ 0: "cosa" });
			const first = renderDaily();
			await screen.findByText("No perdis la teva ratxa");
			expect(screen.queryByRole("alertdialog")).toBeNull();
			fireEvent.click(screen.getByRole("button", { name: action }));
			expect(openSignInMock).toHaveBeenCalledTimes(action === "Entrar" ? 1 : 0);
			expect(screen.queryByText("No perdis la teva ratxa")).toBeNull();
			fireEvent.click(screen.getByRole("button", { name: "Estadístiques" }));
			const dialog = await screen.findByRole("alertdialog");
			expect(within(dialog).queryByText("Entrar")).toBeNull();
			first.unmount();
			renderDaily();
			await screen.findByText("Joc completat!");
			expect(screen.queryByText("No perdis la teva ratxa")).toBeNull();
			fireEvent.click(screen.getByRole("button", { name: "Estadístiques" }));
			expect(await screen.findByText("Guarda la teva ratxa")).toBeTruthy();
		},
	);

	it("skips the first-win offer for a guest who completed an earlier puzzle", async () => {
		installLocalStorageMock({});
		vi.mocked(getSortedAnonymousHistoryEntries).mockReturnValue([
			{ ...playedEntry("2026-04-10"), completed: true },
		]);
		progressState.guessedWordIds = [0];
		vi.mocked(decodeRevealedAnswers).mockResolvedValue({ 0: "cosa" });
		renderDaily();
		await screen.findByText("Joc completat!");
		expect(screen.queryByText("No perdis la teva ratxa")).toBeNull();
	});

	it.each(["iPhone", "Android"])(
		"offers the revised instructions once from day three even after the old prompt on %s",
		async (device) => {
			window.localStorage.setItem("garbuix-install-prompt-v1", "1");
			vi.spyOn(navigator, "userAgent", "get").mockReturnValue(device);
			vi.mocked(getSortedAnonymousHistoryEntries).mockReturnValue([
				playedEntry("2026-04-08"),
				playedEntry("2026-04-10"),
			]);
			const before = renderDaily();
			await screen.findByTestId("daily-grid");
			expect(screen.queryByText("Com fer-ho")).toBeNull();
			before.unmount();
			progressState.guessCount = 1;
			const first = renderDaily();
			const instructions = device === "iPhone" ? /Al Safari/ : /Al Chrome/;
			const toggle = await screen.findByRole("button", { name: "Com fer-ho" });
			expect(screen.queryByText(instructions)).toBeNull();
			fireEvent.click(toggle);
			expect(screen.getByText(instructions)).toBeTruthy();
			fireEvent.click(screen.getByRole("button", { name: "Entesos" }));
			expect(screen.queryByText("Com fer-ho")).toBeNull();
			first.unmount();
			renderDaily();
			await screen.findByTestId("daily-grid");
			expect(screen.queryByText("Com fer-ho")).toBeNull();
		},
	);

	it("skips the browser prompt after playing in the installed app", async () => {
		vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android");
		installMatchMediaMock(false, false, true);
		const app = renderDaily();
		await screen.findByTestId("daily-grid");
		app.unmount();

		installMatchMediaMock();
		vi.mocked(getSortedAnonymousHistoryEntries).mockReturnValue([
			playedEntry("2026-04-08"),
			playedEntry("2026-04-10"),
		]);
		progressState.guessCount = 1;
		renderDaily();
		await screen.findByTestId("daily-grid");
		expect(screen.queryByText("Com fer-ho")).toBeNull();
	});

	it("only counts the installation suggestion as seen once it scrolls into view", async () => {
		vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
		vi.mocked(getSortedAnonymousHistoryEntries).mockReturnValue([
			playedEntry("2026-04-08"),
			playedEntry("2026-04-10"),
		]);
		progressState.guessCount = 1;
		let reportVisibility = (_ratio: number): void => {
			throw new Error("Missing observer");
		};
		vi.stubGlobal(
			"IntersectionObserver",
			class {
				constructor(
					callback: (entries: { intersectionRatio: number }[]) => void,
				) {
					reportVisibility = (ratio) =>
						callback([{ intersectionRatio: ratio }]);
				}
				observe() {}
				disconnect() {}
			},
		);
		const first = renderDaily();
		await screen.findByText("Com fer-ho");
		reportVisibility(0);
		first.unmount();
		const second = renderDaily();
		await screen.findByText("Com fer-ho");
		reportVisibility(1);
		second.unmount();
		renderDaily();
		await screen.findByTestId("daily-grid");
		expect(screen.queryByText("Com fer-ho")).toBeNull();
	});

	it.each([true, false])(
		"uses signed-in history and respects standalone mode (%s)",
		async (standalone) => {
			vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android");
			installMatchMediaMock(false, false, standalone);
			sessionState.activeUser = {
				id: "parent",
				name: "Parent",
				email: "parent@example.com",
			};
			dailyDataState.historyEntries = [
				playedEntry("2026-04-08"),
				playedEntry("2026-04-10"),
			];
			progressState.guessedWordIds = [0];
			vi.mocked(decodeRevealedAnswers).mockResolvedValue({ 0: "cosa" });
			installLocalStorageMock({});
			renderDaily();
			await screen.findByText("Joc completat!");
			expect(screen.queryByText("No perdis la teva ratxa")).toBeNull();
			if (standalone) expect(screen.queryByText("Com fer-ho")).toBeNull();
			else expect(await screen.findByText("Com fer-ho")).toBeTruthy();
		},
	);

	it("triggers haptics on the first touch release", async () => {
		const vibrateMock = installVibrateMock();

		renderDaily();

		const letterButton = screen.getByRole("button", { name: "C" });
		fireEvent.pointerDown(letterButton, {
			button: 0,
			pointerType: "touch",
		});
		expect(vibrateMock).not.toHaveBeenCalled();

		fireEvent.pointerUp(letterButton, {
			button: 0,
			pointerType: "touch",
		});

		expect(vibrateMock).toHaveBeenCalledWith(14);
		expect(
			screen.getByRole<HTMLInputElement>("textbox", { name: "Paraula" }).value,
		).toBe("C");
	});

	it("does not vibrate when the user has disabled vibration", async () => {
		installLocalStorageMock({
			"paraules-welcome-seen-v1": "1",
			"paraules-vibration-v1": "0",
		});
		const vibrateMock = installVibrateMock();

		renderDaily();

		const letterButton = screen.getByRole("button", { name: "C" });
		fireEvent.pointerUp(letterButton, {
			button: 0,
			pointerType: "touch",
		});

		expect(vibrateMock).not.toHaveBeenCalled();
	});

	it("does not vibrate when the device prefers reduced motion and no preference is set", async () => {
		installMatchMediaMock(true);
		installLocalStorageMock();
		const vibrateMock = installVibrateMock();

		renderDaily();

		const letterButton = screen.getByRole("button", { name: "C" });
		fireEvent.pointerUp(letterButton, {
			button: 0,
			pointerType: "touch",
		});

		expect(vibrateMock).not.toHaveBeenCalled();
	});

	it("vibrates when the user enabled vibration despite reduced motion", async () => {
		installMatchMediaMock(true);
		installLocalStorageMock({
			"paraules-welcome-seen-v1": "1",
			"paraules-vibration-v1": "1",
		});
		const vibrateMock = installVibrateMock();

		renderDaily();

		const letterButton = screen.getByRole("button", { name: "C" });
		fireEvent.pointerUp(letterButton, {
			button: 0,
			pointerType: "touch",
		});

		expect(vibrateMock).toHaveBeenCalledWith(14);
	});
});
