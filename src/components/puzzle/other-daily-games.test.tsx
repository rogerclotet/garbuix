// @vitest-environment jsdom

import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { writeMiniSave } from "@/lib/mini-local";
import { saveAccountPuzzleCache } from "@/lib/puzzle-local";
import { createEmptyProgressState } from "@/lib/puzzle-progress";
import { getDailyGameStatuses } from "@/lib/puzzle-server-fns";
import { writeQuadratSave } from "@/lib/quadrat-local";
import { writeSyllableSave } from "@/lib/syllable-local";
import type { GameMode } from "@/lib/use-rendered-route";
import { OtherDailyGames } from "./other-daily-games";

vi.mock("@/lib/puzzle-server-fns", () => ({
	getDailyGameStatuses: vi.fn(),
}));

const dateKey = "2026-04-11";
const completedAt = `${dateKey}T12:00:00.000Z`;

beforeEach(() => {
	const saves = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => saves.get(key) ?? null,
		setItem: (key: string, value: string) => saves.set(key, value),
	});
	vi.mocked(getDailyGameStatuses).mockReset();
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function renderOtherGames(game: GameMode, userId: string | null = null) {
	const root = createRootRoute();
	const home = createRoute({
		getParentRoute: () => root,
		path: "/",
		component: () => (
			<OtherDailyGames game={game} dateKey={dateKey} userId={userId} />
		),
	});
	const router = createRouter({
		routeTree: root.addChildren([home]),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	render(<RouterProvider router={router} />);
	return router;
}

function emptyProgress(id: string) {
	return createEmptyProgressState({ id, initialShuffledLetters: [] });
}

async function expectRecommendations(paths: string[]) {
	fireEvent.click(await screen.findByText("Altres jocs d’avui"));
	const games = await screen.findByRole("navigation", {
		name: "Altres jocs d’avui",
	});
	const links = within(games).getAllByRole("link");
	expect(links.map((link) => link.getAttribute("href"))).toEqual(paths);
}

it("puts games in progress first and omits the current mode and games already completed", async () => {
	writeQuadratSave(null, "2026-04-10", {
		...emptyProgress("quadrat:2026-04-10"),
		guessCount: 1,
	});
	writeMiniSave(null, dateKey, {
		...emptyProgress(`mini:${dateKey}`),
		hintsUsed: 1,
	});
	writeSyllableSave(null, dateKey, {
		...emptyProgress(`syllable:${dateKey}`),
		completedAt,
	});

	renderOtherGames("regular");
	await expectRecommendations(["/mini", "/quadrat"]);
});

it("combines browser saves and synced progress for the active account", async () => {
	writeMiniSave("player", dateKey, {
		...emptyProgress(`mini:${dateKey}`),
		guessCount: 1,
	});
	writeSyllableSave("another-player", dateKey, {
		...emptyProgress(`syllable:${dateKey}`),
		completedAt,
	});
	vi.mocked(getDailyGameStatuses).mockResolvedValue({
		userId: "player",
		statuses: {
			regular: "unplayed",
			quadrat: "complete",
			mini: "unplayed",
			syllables: "unplayed",
		},
	});

	renderOtherGames("quadrat", "player");
	await waitFor(() => {
		expect(getDailyGameStatuses).toHaveBeenCalledWith({
			data: { dateKey },
		});
	});
	await expectRecommendations(["/mini", "/", "/sillabes"]);
});

it("hides the section when all the other games are completed", async () => {
	writeQuadratSave(null, dateKey, {
		...emptyProgress(`quadrat:${dateKey}`),
		completedAt,
	});
	writeMiniSave("player", dateKey, {
		...emptyProgress(`mini:${dateKey}`),
		completedAt,
	});
	writeSyllableSave("player", dateKey, {
		...emptyProgress(`syllable:${dateKey}`),
		completedAt,
	});

	const router = renderOtherGames("regular", "player");
	await waitFor(() => expect(router.state.status).toBe("idle"));
	expect(screen.queryByText("Altres jocs d’avui")).toBeNull();
	expect(getDailyGameStatuses).not.toHaveBeenCalled();
});

it("keeps a Classic finish with pending sync out of the other games", async () => {
	const puzzleId = "classic-puzzle";
	saveAccountPuzzleCache("player", dateKey, {
		puzzleId,
		totalWords: 1,
		baseProgress: emptyProgress(puzzleId),
		queuedEvents: [
			{
				id: "last-word",
				at: completedAt,
				type: "guess_added",
				payload: { guessHash: "guess", matchedWordId: 0, unlockToken: "token" },
			},
		],
	});
	vi.mocked(getDailyGameStatuses).mockRejectedValue(new Error("Offline"));
	renderOtherGames("mini", "player");
	await expectRecommendations(["/quadrat", "/sillabes"]);
});
