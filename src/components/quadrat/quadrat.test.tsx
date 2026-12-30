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
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { toast } from "sonner";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { useGameShareAction } from "@/components/puzzle/game-share-store";
import { getSkipSharePreview } from "@/lib/anon-identity";
import { renderPuzzleCardCanvas } from "@/lib/puzzle-card";
import { createGuessHash } from "@/lib/puzzle-crypto";
import { createEmptyProgressState } from "@/lib/puzzle-progress";
import {
	connectionKey,
	findWordPaths,
	getCellCol,
	getCellRow,
	getPathConnectionKeys,
	getWordFromPath,
} from "@/lib/quadrat-board";
import { readQuadratSaves, writeQuadratSave } from "@/lib/quadrat-local";
import { getQuadratClues } from "@/lib/quadrat-server-fns";
import type {
	QuadratPuzzlePrivate,
	QuadratPuzzlePublic,
} from "@/lib/quadrat-types";
import { shareCanvasImage } from "@/lib/share-image";
import { quadratFixture } from "@/test/quadrat-fixture";
import { Quadrat } from "./quadrat";
import { QuadratSolution } from "./quadrat-solution";
import {
	setQuadratTutorialOpen,
	useQuadratTutorialOpen,
} from "./quadrat-tutorial-store";

vi.mock("@/lib/quadrat-server-fns", () => ({
	getQuadratPageData: vi.fn(),
	syncQuadratProgress: vi.fn(),
	getQuadratClues: vi.fn(),
	getQuadratCompletedHistory: vi.fn(),
}));

vi.mock("@/lib/puzzle-card", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/puzzle-card")>()),
	renderPuzzleCardCanvas: vi.fn(),
}));

vi.mock("@/lib/share-image", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/share-image")>()),
	shareCanvasImage: vi.fn(),
}));

// Matches the board's layout: tiles one unit wide with 0.55-unit gaps.
const PITCH = 1.55;
const SPAN = 4 + 3 * 0.55;
const UNIT_PX = 100;

let puzzle: QuadratPuzzlePublic;
let privateSnapshot: QuadratPuzzlePrivate;

beforeAll(async () => {
	({ puzzle, privateSnapshot } = await quadratFixture());
});

beforeEach(() => {
	vi.mocked(getQuadratClues).mockResolvedValue({ kind: "ok", clues: {} });
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
		x: 0,
		y: 0,
		left: 0,
		top: 0,
		width: SPAN * UNIT_PX,
		height: SPAN * UNIT_PX,
		right: SPAN * UNIT_PX,
		bottom: SPAN * UNIT_PX,
		toJSON: () => ({}),
	});
	// jsdom has no pointer capture.
	HTMLElement.prototype.setPointerCapture = vi.fn();
	const values = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => values.set(key, value),
		removeItem: (key: string) => values.delete(key),
	});
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	setQuadratTutorialOpen(false);
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("renders the original tile counts and connections in yesterday's solution", () => {
	const { container } = render(
		<QuadratSolution
			{...puzzle}
			words={privateSnapshot.words.map((word) => word.displayWord)}
		/>,
	);

	expect(container.querySelectorAll("svg line")).toHaveLength(
		puzzle.connections.length,
	);
	expect(screen.getAllByRole("img").map((tile) => tile.textContent)).toEqual(
		puzzle.letters.map(
			(letter, cell) => `${letter.toUpperCase()}${puzzle.cellUses[cell]}`,
		),
	);
});

function stubDesktopLayout() {
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: query === "(min-width: 1024px)",
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	}));
}

function renderQuadrat() {
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory({ initialEntries: ["/quadrat"] }),
	});
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={queryClient}>
			<RouterContextProvider router={router}>{children}</RouterContextProvider>
		</QueryClientProvider>
	);
	return render(
		<Quadrat
			initialData={{
				puzzle,
				progress: null,
				initialFrame: null,
				initialClues: {},
				initialHistory: null,
				userId: null,
				rolloverAt: new Date(Date.now() + 60_000).toISOString(),
			}}
		/>,
		{ wrapper },
	);
}

function centerOf(cell: number) {
	return {
		clientX: (getCellCol(cell) * PITCH + 0.5) * UNIT_PX,
		clientY: (getCellRow(cell) * PITCH + 0.5) * UNIT_PX,
	};
}

function drag(board: HTMLElement, path: readonly number[], release = true) {
	const [first, ...rest] = path;
	if (first === undefined) throw new Error("Empty path");
	fireEvent.pointerDown(board, {
		...centerOf(first),
		pointerId: 1,
		pointerType: "touch",
	});
	for (const cell of rest) {
		fireEvent.pointerMove(board, { ...centerOf(cell), pointerId: 1 });
	}
	if (release) fireEvent.pointerUp(board, { pointerId: 1 });
}

function usesOf(cell: number): number {
	const label =
		document
			.querySelector(`[data-cell="${cell}"]`)
			?.getAttribute("aria-label") ?? "";
	return Number(label.match(/(\d+) paraul/)?.[1] ?? 0);
}

it("server-renders the public letter tiles and connections before play", () => {
	const html = renderToString(
		<QueryClientProvider client={new QueryClient()}>
			<Quadrat
				initialData={{
					puzzle,
					progress: null,
					initialFrame: null,
					initialClues: {},
					initialHistory: null,
					userId: null,
					rolloverAt: new Date(Date.now() + 60_000).toISOString(),
				}}
			/>
		</QueryClientProvider>,
	);
	const document = new DOMParser().parseFromString(html, "text/html");
	const tiles = [...document.querySelectorAll("[data-cell]")];

	expect(tiles.map((tile) => tile.firstChild?.textContent)).toEqual(
		puzzle.letters.map((letter) => letter.toUpperCase()),
	);
	expect(document.querySelectorAll("svg line")).toHaveLength(
		puzzle.connections.length,
	);
	expect(document.querySelector('[data-slot="current-guess"]')).toBeTruthy();
	expect(
		document.querySelector('fieldset[aria-disabled="true"] [data-cell]'),
	).toBeTruthy();
	expect(document.querySelector('[role="progressbar"]')).toBeNull();
});

it("finds a word by dragging, lowers its letters' counts and saves it", async () => {
	const vibrate = vi.fn();
	vi.stubGlobal("navigator", { vibrate });
	const { container } = renderQuadrat();
	const board = await screen.findByRole("group", { name: /Tauler de lletres/ });
	const [word] = privateSnapshot.words;
	if (!word) throw new Error("Fixture has no words");
	const usesBefore = word.path.map(usesOf);
	const currentGuess = () =>
		container.querySelector('[data-slot="current-guess"]')?.textContent;

	drag(board, word.path, false);
	expect(vibrate).toHaveBeenCalledWith(14);
	expect(currentGuess()).toBe(
		getWordFromPath(puzzle.letters, word.path).toUpperCase(),
	);
	fireEvent.pointerUp(board, { pointerId: 1 });

	// The found word stays over the panel in green.
	await waitFor(() => {
		const feedback = container.querySelector('[data-slot="submit-feedback"]');
		expect(feedback?.getAttribute("data-feedback-kind")).toBe("new_word");
		expect(feedback?.classList.contains("held-found-word")).toBe(true);
	});
	expect(vibrate).toHaveBeenCalledWith([14, 28, 20]);
	// The meter follows the decoded progress, which can land a beat later.
	await waitFor(() =>
		expect(
			screen
				.getByRole("progressbar", { name: "Paraules trobades" })
				.getAttribute("aria-valuenow"),
		).toBe("1"),
	);
	// The word's tiles light up in green while it shows.
	for (const cell of word.path) {
		expect(
			document
				.querySelector(`[data-cell="${cell}"]`)
				?.classList.contains("quadrat-found-cell"),
		).toBe(true);
	}

	// The mobile list is part of the page and the shortcut moves focus to it.
	const list = screen.getByRole("region", { name: "Paraules del dia" });
	expect(within(list).getByText(word.displayWord.toUpperCase())).toBeTruthy();
	const scrollToList = vi.fn();
	Object.assign(list, { scrollIntoView: scrollToList });
	fireEvent.click(screen.getByRole("button", { name: "Paraules" }));
	expect(document.activeElement).toBe(list);
	expect(scrollToList).toHaveBeenCalledExactlyOnceWith({
		behavior: "smooth",
		block: "start",
	});
	await waitFor(() =>
		expect(word.path.map(usesOf)).toEqual(usesBefore.map((uses) => uses - 1)),
	);
	expect(readQuadratSaves(null)[puzzle.dateKey]?.guessedWordIds).toEqual([
		word.id,
	]);
});

it("cancels an interrupted selection without submitting on the later release", async () => {
	const { container } = renderQuadrat();
	const board = await screen.findByRole("group", { name: /Tauler de lletres/ });
	const [word] = privateSnapshot.words;
	if (!word) throw new Error("Fixture has no words");
	drag(board, word.path, false);
	fireEvent.pointerCancel(board, { pointerId: 1 });
	fireEvent.pointerUp(board, { pointerId: 1 });
	expect(
		container.querySelector('[data-slot="current-guess"]')?.textContent,
	).toBe("");
	expect(container.querySelector('[data-slot="submit-feedback"]')).toBeNull();
	expect(readQuadratSaves(null)[puzzle.dateKey]).toBeUndefined();
});

it("cancels a drag shorter than a word without counting it", async () => {
	const { container } = renderQuadrat();
	const board = await screen.findByRole("group", { name: /Tauler de lletres/ });
	const [word] = privateSnapshot.words;
	if (!word) throw new Error("Fixture has no words");

	drag(board, word.path.slice(0, 3));

	expect(container.querySelector('[data-slot="submit-feedback"]')).toBeNull();
	expect(
		container.querySelector('[data-slot="current-guess"]')?.textContent,
	).toBe("");
	expect(readQuadratSaves(null)[puzzle.dateKey]).toBeUndefined();
});

it("keeps a drag on drawn connections and away from visited letters", async () => {
	const { container } = renderQuadrat();
	const board = await screen.findByRole("group", { name: /Tauler de lletres/ });
	const [word] = privateSnapshot.words;
	if (!word) throw new Error("Fixture has no words");
	const [first, second] = word.path as [number, number];
	const drawn = new Set(
		puzzle.connections.map(({ cells: [left, right] }) => `${left}-${right}`),
	);
	const isDrawn = (left: number, right: number) =>
		drawn.has(`${Math.min(left, right)}-${Math.max(left, right)}`);
	const neighbours = Array.from({ length: 16 }, (_, cell) => cell).filter(
		(cell) =>
			cell !== first &&
			Math.abs(getCellRow(cell) - getCellRow(first)) <= 1 &&
			Math.abs(getCellCol(cell) - getCellCol(first)) <= 1,
	);
	const undrawn = neighbours.find((cell) => !isDrawn(first, cell));
	const currentGuess = () =>
		container.querySelector('[data-slot="current-guess"]')?.textContent;

	if (undrawn !== undefined) {
		drag(board, [first, undrawn], false);
		expect(currentGuess()).toBe(puzzle.letters[first]?.toUpperCase());
		fireEvent.pointerUp(board, { pointerId: 1 });
	}

	// Moving back onto the previous letter undoes the last step.
	drag(board, [first, second, first], false);
	expect(currentGuess()).toBe(puzzle.letters[first]?.toUpperCase());
	fireEvent.pointerUp(board, { pointerId: 1 });
});

it("spends a clue on an unfound word and marks where it starts", async () => {
	stubDesktopLayout();
	vi.mocked(getQuadratClues).mockImplementation(async ({ data }) => ({
		kind: "ok",
		clues: Object.fromEntries(
			data.wordIds.map((id) => [id, `Pista de la paraula ${id}.`]),
		),
	}));
	renderQuadrat();
	await screen.findByRole("group", { name: /Tauler de lletres/ });

	// Keyboard activation skips the hold.
	fireEvent.click(screen.getByRole("button", { name: /Pista \(3\)/ }));

	const saved = await waitFor(() => {
		const progress = readQuadratSaves(null)[puzzle.dateKey];
		expect(progress?.clueWordIds).toHaveLength(1);
		return progress;
	});
	const cluedId = saved?.clueWordIds[0];
	const clued = privateSnapshot.words.find(({ id }) => id === cluedId);
	if (!clued) throw new Error("Clue went to an unknown word");

	// The label follows the decoded progress, which can land a beat later.
	await screen.findByRole("button", { name: /Pista \(2\)/ });
	expect(
		document.querySelector(`[data-cell="${clued.path[0]}"] .quadrat-clue-ring`),
	).toBeTruthy();
	const list = screen.getByRole("region", { name: "Paraules del dia" });
	const prefix = getWordFromPath(
		puzzle.letters,
		clued.path.slice(0, 2),
	).toUpperCase();
	const row = within(list).getByRole("button", {
		name: new RegExp(`Mostra al tauler la pista de ${prefix}`),
	});
	expect(row.textContent).toContain(
		`${prefix}${"_".repeat(clued.path.length - 2)}`,
	);
	await within(row).findByText(`Pista de la paraula ${clued.id}.`);
	expect(within(list).getAllByText(/Per descobrir/)).toHaveLength(1);
});

it("keeps clues playable when unused credits outnumber unclued words", async () => {
	const [clued, unclued, ...found] = privateSnapshot.words;
	if (!clued || !unclued) throw new Error("Fixture needs two missing words");
	const clueWordIds = [clued.id, ...found.slice(0, 5).map(({ id }) => id)];
	const guessHashes = await Promise.all(
		puzzle.validNormalizedGuesses
			.slice(0, 60)
			.map((word) => createGuessHash(puzzle.id, word)),
	);
	writeQuadratSave(null, puzzle.dateKey, {
		...createEmptyProgressState({ id: puzzle.id, initialShuffledLetters: [] }),
		guessedWordIds: found.map(({ id }) => id),
		clueWordIds,
		hintsUsed: clueWordIds.length,
		guessHashes,
	});
	const { container } = renderQuadrat();
	const request = await screen.findByRole("button", { name: "Pista (1)" });
	fireEvent.click(request);
	const replay = await screen.findByRole("button", {
		name: "Repassa pistes",
	});
	expect(replay).toHaveProperty("disabled", false);
	const saved = readQuadratSaves(null)[puzzle.dateKey];
	expect(saved?.clueWordIds).toEqual([...clueWordIds, unclued.id]);
	expect(saved?.hintsUsed).toBe(7);

	for (const word of [clued, unclued]) {
		fireEvent.click(replay);
		expect(
			container.querySelector(".quadrat-clue-ring")?.parentElement?.dataset
				.cell,
		).toBe(String(word.path[0]));
	}
	expect(readQuadratSaves(null)[puzzle.dateKey]).toEqual(saved);
});

it("returns from the mobile word list to replay a saved clue for four seconds", async () => {
	const [clued] = privateSnapshot.words;
	if (!clued) throw new Error("Fixture has no words");
	writeQuadratSave(null, puzzle.dateKey, {
		...createEmptyProgressState({ id: puzzle.id, initialShuffledLetters: [] }),
		clueWordIds: [clued.id],
		hintsUsed: 1,
	});
	const { container } = renderQuadrat();
	const hintButton = await screen.findByRole("button", { name: "Pista (2)" });
	const board = screen.getByRole("group", { name: /Tauler de lletres/ });
	const boardContainer = board.parentElement;
	if (!boardContainer) throw new Error("Board has no container");
	const scrollToBoard = vi.fn();
	Object.assign(boardContainer, { scrollIntoView: scrollToBoard });
	const boardHighlight = () => container.querySelector(".quadrat-clue-ring");
	expect(boardHighlight()).toBeNull();

	const list = screen.getByRole("region", { name: "Paraules del dia" });
	const replay = within(list).getByRole("button", {
		name: /Mostra al tauler la pista/,
	});
	vi.useFakeTimers();
	fireEvent.click(replay);
	expect(document.activeElement).toBe(boardContainer);
	expect(scrollToBoard).toHaveBeenCalledOnce();
	expect(boardHighlight()?.parentElement?.dataset.cell).toBe(
		String(clued.path[0]),
	);
	act(() => vi.advanceTimersByTime(3_999));
	expect(boardHighlight()).toBeTruthy();
	act(() => vi.advanceTimersByTime(1));
	expect(boardHighlight()).toBeNull();
	expect(hintButton.textContent).toContain("Pista (2)");
	expect(readQuadratSaves(null)[puzzle.dateKey]?.hintsUsed).toBe(1);
});

it("keeps the word list beside the board on a desktop", async () => {
	stubDesktopLayout();
	renderQuadrat();
	await screen.findByRole("group", { name: /Tauler de lletres/ });

	expect(screen.getByRole("region", { name: "Paraules del dia" })).toBeTruthy();
	expect(screen.queryByRole("button", { name: /^Paraules/ })).toBeNull();
});

function findExtraWordPath(index = 0): { word: string; path: number[] } {
	const word = puzzle.validNormalizedGuesses[index];
	if (!word) throw new Error(`Fixture has no extra word at index ${index}`);
	const drawn = new Set(
		puzzle.connections.map(({ cells: [left, right] }) =>
			connectionKey(left, right),
		),
	);
	const path = findWordPaths(puzzle.letters, word).find((candidate) =>
		getPathConnectionKeys(candidate).every((key) => drawn.has(key)),
	);
	if (!path) throw new Error(`Fixture has no traceable path for ${word}`);
	return { word, path };
}

it("counts saved extras and unlocks a requestable hint on the fifth distinct word", async () => {
	const clueWordIds = puzzle.wordSlots.slice(0, 3).map(({ id }) => id);
	const guessHashes = await Promise.all(
		puzzle.validNormalizedGuesses
			.slice(0, 4)
			.map((word) => createGuessHash(puzzle.id, word)),
	);
	writeQuadratSave(null, puzzle.dateKey, {
		...createEmptyProgressState({ id: puzzle.id, initialShuffledLetters: [] }),
		clueWordIds,
		hintsUsed: clueWordIds.length,
		guessHashes,
		guessCount: guessHashes.length,
	});
	const rewardToast = vi.spyOn(toast, "success");
	renderQuadrat();
	const board = await screen.findByRole("group", { name: /Tauler de lletres/ });
	const meter = screen.getByRole("progressbar", {
		name: "Paraules vàlides de fora del joc",
	});
	expect(meter.getAttribute("aria-valuenow")).toBe("4");
	expect(screen.getByRole("button", { name: "Pista (0)" })).toHaveProperty(
		"disabled",
		true,
	);
	expect(rewardToast).not.toHaveBeenCalled();

	const fifth = findExtraWordPath(4);
	drag(board, fifth.path);
	await screen.findByText("Paraula extra");
	const hint = await screen.findByRole("button", { name: "Pista (1)" });
	expect(meter.getAttribute("aria-valuenow")).toBe("0");
	expect(rewardToast).toHaveBeenCalledWith("Pista desbloquejada!", {
		description: "Has trobat 5 paraules vàlides de fora del joc.",
	});
	expect(readQuadratSaves(null)[puzzle.dateKey]?.clueWordIds).toEqual(
		clueWordIds,
	);

	drag(board, fifth.path);
	await screen.findByText("Ja l’has trobada");
	expect(screen.queryByText("Paraula extra")).toBeNull();
	expect(readQuadratSaves(null)[puzzle.dateKey].bonusWordsFound).toBe(5);
	expect(meter.getAttribute("aria-valuenow")).toBe("0");
	await waitFor(() => expect(hint).toHaveProperty("disabled", false));
	expect(rewardToast).toHaveBeenCalledTimes(1);
	fireEvent.click(hint);
	await screen.findByRole("button", { name: "Pista (0)" });
	expect(readQuadratSaves(null)[puzzle.dateKey]?.hintsUsed).toBe(4);
});

it("lists found words and shares the starting board after completion", async () => {
	const day = new Date(`${puzzle.dateKey}T12:00:00Z`);
	for (let offset = 1; offset <= 2; offset++) {
		day.setUTCDate(day.getUTCDate() - 1);
		const dateKey = day.toISOString().slice(0, 10);
		writeQuadratSave(null, dateKey, {
			...createEmptyProgressState({
				id: `quadrat:${dateKey}`,
				initialShuffledLetters: puzzle.letters,
			}),
			completedAt: day.toISOString(),
		});
	}
	renderQuadrat();
	render(<ShareHeaderProbe />);
	const board = await screen.findByRole("group", { name: /Tauler de lletres/ });
	const extra = findExtraWordPath();
	const shareButton = () =>
		screen.queryByRole("button", { name: "Compartir resultat" });
	expect(shareButton()).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Pista (3)" }));
	await screen.findByRole("button", { name: "Pista (2)" });

	drag(board, extra.path);
	await waitFor(() =>
		expect(readQuadratSaves(null)[puzzle.dateKey]?.guessHashes.length).toBe(1),
	);
	for (const [index, word] of privateSnapshot.words.entries()) {
		drag(board, word.path);
		await waitFor(() =>
			expect(
				readQuadratSaves(null)[puzzle.dateKey]?.guessedWordIds,
			).toHaveLength(index + 1),
		);
	}

	const list = await screen.findByRole(
		"region",
		{ name: "Paraules trobades" },
		{ timeout: 5_000 },
	);
	expect(screen.getByRole("heading", { name: "Joc completat!" })).toBeTruthy();
	expect(screen.getByText("Ratxa de 3 dies")).toBeTruthy();
	expect(
		within(
			screen.getByRole("region", { name: "Resultat del joc" }),
		).queryByRole("button", { name: "Compartir resultat" }),
	).toBeNull();
	const statsButton = screen.getByRole("button", { name: "Estadístiques" });
	expect(screen.queryByRole("alertdialog")).toBeNull();
	fireEvent.click(statsButton);
	const stats = within(
		await screen.findByRole("alertdialog", { name: "Estadístiques" }),
	);
	expect(stats.getByText("Acabat a les")).toBeTruthy();
	expect(stats.getByText("Paraules")).toBeTruthy();
	expect(stats.queryByText("Classificació del dia")).toBeNull();
	fireEvent.click(stats.getByRole("button", { name: "Tancar" }));
	await waitFor(() => expect(document.activeElement).toBe(statsButton));
	const items = await within(list).findAllByRole("listitem");
	expect(items).toHaveLength(privateSnapshot.words.length + 1);
	for (const word of privateSnapshot.words) {
		expect(within(list).getByText(word.displayWord.toUpperCase())).toBeTruthy();
	}
	expect(within(list).getByText(extra.word.toUpperCase())).toBeTruthy();
	expect(screen.queryByRole("button", { name: /^Paraules/ })).toBeNull();

	// The list with definitions follows below the board on a phone.
	const wordsPanel = screen.getByRole("region", { name: "Paraules del dia" });
	expect(
		within(wordsPanel).getAllByRole("link", { name: /a l'Optimot$/ }),
	).toHaveLength(privateSnapshot.words.length);

	const canvas = document.createElement("canvas");
	vi.spyOn(canvas, "toBlob").mockImplementation((callback) => {
		callback(new Blob([], { type: "image/png" }));
	});
	vi.stubGlobal(
		"URL",
		class extends URL {
			static createObjectURL = vi.fn(() => "blob:quadrat-preview");
			static revokeObjectURL = vi.fn();
		},
	);
	vi.mocked(renderPuzzleCardCanvas).mockReturnValue(canvas);
	vi.mocked(shareCanvasImage).mockResolvedValue("shared");

	fireEvent.click(screen.getByRole("button", { name: "Compartir resultat" }));
	const preview = screen.getByRole("alertdialog", {
		name: "Compartir el resultat",
	});
	await within(preview).findByRole("img", {
		name: "Vista prèvia de la imatge a compartir",
	});
	expect(renderPuzzleCardCanvas).toHaveBeenLastCalledWith({
		kind: "quadrat",
		puzzle: {
			dateKey: puzzle.dateKey,
			letters: puzzle.letters,
			cellUses: puzzle.cellUses,
			connections: puzzle.connections,
		},
		stats: [
			{ value: String(privateSnapshot.words.length + 1), label: "Intents" },
			{ value: "1", label: "Pista" },
		],
	});

	fireEvent.click(
		within(preview).getByRole("switch", { name: "No ho tornis a mostrar" }),
	);
	fireEvent.click(within(preview).getByRole("button", { name: "Compartir" }));
	expect(shareCanvasImage).toHaveBeenCalledWith({
		canvas,
		filename: `garbuix-quadrat-${puzzle.dateKey}.png`,
		text: "Garbuix quadrat https://garbuix.app/quadrat",
	});
	expect(getSkipSharePreview()).toBe(true);
	await waitFor(() => expect(document.activeElement).toBe(shareButton()));
	fireEvent.click(screen.getByRole("button", { name: "Compartir resultat" }));
	expect(screen.queryByRole("alertdialog")).toBeNull();
	expect(shareCanvasImage).toHaveBeenCalledTimes(2);
});

function ShareHeaderProbe() {
	const action = useGameShareAction();
	return action?.game === "quadrat" ? (
		<button
			type="button"
			onClick={(event) => action.onShare(event.currentTarget)}
		>
			Compartir resultat
		</button>
	) : null;
}

function TutorialProbe() {
	return useQuadratTutorialOpen() ? <p>Tutorial obert</p> : null;
}

it("starts on the game and opens the tutorial from its button", async () => {
	renderQuadrat();
	render(<TutorialProbe />);
	await screen.findByRole("progressbar", { name: "Paraules trobades" });
	expect(screen.queryByText("Tutorial obert")).toBeNull();

	fireEvent.click(screen.getByRole("button", { name: "Com s'hi juga" }));
	expect(screen.getByText("Tutorial obert")).toBeTruthy();
});
