// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePublishGameShare } from "@/components/puzzle/game-share-store";
import { withGameHistory } from "@/lib/game-history";
import { initializeSwitcherNotice } from "@/lib/puzzle-local";
import Header from "./header";

vi.mock("@/lib/use-active-session-user", () => ({
	useActiveSessionUser: (activeUser: unknown) => ({
		activeUser,
		session: { isPending: false },
	}),
}));
vi.mock("@/lib/use-clue-requests", () => ({
	useClueRequests: () => ({ incomingRequests: [] }),
}));
vi.mock("@/components/daily/how-to-play-dialog", () => ({
	HowToPlayDialog: () => null,
}));
vi.mock("@/components/mini/mini-help-dialog", () => ({
	MiniHelpDialog: () => null,
}));
beforeEach(() => {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.restoreAllMocks();
});

async function setup(initialEntry = "/", signedIn = false) {
	const root = createRootRoute({
		loader: () => ({ sessionUser: signedIn ? { name: "Joana" } : null }),
		component: Header,
	});
	const routeTree = root.addChildren(
		[
			"/",
			"/mini",
			"/mini/dies-anteriors",
			"/sillabes",
			"/quadrat",
			"/quadrat/dies-anteriors",
			"/preferencies",
			"/privacitat",
		].map((path) => createRoute({ getParentRoute: () => root, path })),
	);
	const history = createMemoryHistory({ initialEntries: [initialEntry] });
	const router = createRouter({ routeTree, history: withGameHistory(history) });
	render(<RouterProvider router={router} />);
	await screen.findByRole("button", { name: /^Obrir el menú/ });
	return router;
}

async function switchGame(name: string) {
	fireEvent.pointerDown(
		screen.getByRole("button", { name: /^Canvia de joc/ }),
		{
			button: 0,
			ctrlKey: false,
			pointerType: "mouse",
		},
	);
	fireEvent.click(await screen.findByRole("menuitem", { name }));
}

it("returns to the original Garbuix entry after repeated game switches", async () => {
	const router = await setup();
	for (let visit = 0; visit < 3; visit++) {
		await switchGame("Garbuix mini");
		await waitFor(() => expect(router.state.location.pathname).toBe("/mini"));
		await switchGame("Garbuix!");
		await waitFor(() => expect(router.state.location.pathname).toBe("/"));
		expect(router.history.location.state.__TSR_index).toBe(0);
		await act(async () => router.history.back());
		expect(router.state.location.pathname).toBe("/");
	}
});

it("rewinds Mini history to the puzzle, so browser Back then reaches Garbuix", async () => {
	const router = await setup();
	await switchGame("Garbuix mini");
	await waitFor(() => expect(router.state.location.pathname).toBe("/mini"));
	await act(async () => router.navigate({ to: "/mini/dies-anteriors" }));
	fireEvent.click(screen.getByRole("button", { name: "Tornar" }));
	await waitFor(() => expect(router.state.location.pathname).toBe("/mini"));
	await act(async () => router.history.back());
	await waitFor(() => expect(router.state.location.pathname).toBe("/"));
});

it("returns to Classic through the game title after leaving Mini history", async () => {
	const router = await setup();
	await act(async () => router.navigate({ to: "/mini" }));
	await act(async () => router.navigate({ to: "/mini/dies-anteriors" }));
	fireEvent.click(screen.getByRole("button", { name: "Tornar" }));
	await screen.findByRole("button", { name: /^Canvia de joc/ });
	await switchGame("Garbuix!");
	await waitFor(() => expect(router.state.location.pathname).toBe("/"));
	expect(router.history.location.state.__TSR_index).toBe(0);
});

it.each(["/mini", "/sillabes", "/quadrat"])(
	"replaces a direct %s entry when returning to Garbuix",
	async (path) => {
		const router = await setup(path);
		await switchGame("Garbuix!");
		await waitFor(() => expect(router.state.location.pathname).toBe("/"));
		expect(router.history.length).toBe(1);
	},
);

it("keeps browser Back and Forward working through Mini's history", async () => {
	const router = await setup();
	await act(async () => router.navigate({ to: "/mini" }));
	await act(async () => router.navigate({ to: "/mini/dies-anteriors" }));
	await act(async () => router.history.back());
	await waitFor(() => expect(router.state.location.pathname).toBe("/mini"));
	await act(async () => router.history.back());
	await waitFor(() => expect(router.state.location.pathname).toBe("/"));
	await act(async () => router.history.forward());
	await waitFor(() => expect(router.state.location.pathname).toBe("/mini"));
	await switchGame("Garbuix!");
	await waitFor(() => expect(router.state.location.pathname).toBe("/"));
	expect(router.history.location.state.__TSR_index).toBe(0);
});

it("preserves game ancestors when the router and header remount", async () => {
	const router = await setup();
	await act(async () => router.navigate({ to: "/mini" }));
	await act(async () => router.navigate({ to: "/mini/dies-anteriors" }));
	cleanup();
	localStorage.clear();
	const reloaded = createRouter({
		routeTree: router.routeTree,
		history: router.history,
	});
	render(<RouterProvider router={reloaded} />);
	await screen.findByRole("button", { name: "Tornar" });
	fireEvent.click(screen.getByRole("button", { name: "Tornar" }));
	await waitFor(() => expect(reloaded.state.location.pathname).toBe("/mini"));
	await switchGame("Garbuix!");
	await waitFor(() => expect(reloaded.state.location.pathname).toBe("/"));
	expect(reloaded.history.location.state.__TSR_index).toBe(0);
});

it("still rewinds regular Garbuix's inner pages", async () => {
	const router = await setup();
	await act(async () => router.navigate({ to: "/preferencies" }));
	await act(async () => router.navigate({ to: "/privacitat" }));
	fireEvent.click(screen.getByRole("button", { name: "Tornar" }));
	await waitFor(() => expect(router.state.location.pathname).toBe("/"));
	expect(router.history.location.state.__TSR_index).toBe(0);
});

function openMenu() {
	fireEvent.pointerDown(screen.getByRole("button", { name: "Obrir el menú" }), {
		button: 0,
		ctrlKey: false,
		pointerType: "mouse",
	});
}

it("shows the switcher note once, only where the title is available", async () => {
	localStorage.setItem("garbuix-mini-v1:guest", "{}");
	initializeSwitcherNotice();
	const router = await setup("/preferencies");
	openMenu();
	const history = await screen.findByRole("menuitem", { name: "Historial" });
	expect(screen.queryByRole("note")).toBeNull();
	fireEvent.keyDown(history, { key: "Escape" });
	await act(async () => router.navigate({ to: "/mini" }));
	openMenu();
	const note = await screen.findByRole("note");
	expect(note.textContent).toContain("títol");
	fireEvent.keyDown(note, { key: "Escape" });
	cleanup();
	initializeSwitcherNotice();
	await setup("/quadrat");
	openMenu();
	await screen.findByRole("menu");
	expect(screen.queryByRole("note")).toBeNull();
});

it("does not turn first-time players into returning players on reload", async () => {
	initializeSwitcherNotice();
	localStorage.setItem("paraules-device-id-v1", "device");
	initializeSwitcherNotice();
	await setup();
	openMenu();
	await screen.findByRole("menu");
	expect(screen.queryByRole("note")).toBeNull();
});

it("skips the note if the player already found the switcher", async () => {
	localStorage.setItem("paraules-device-id-v1", "device");
	initializeSwitcherNotice();
	await setup();
	await switchGame("Garbuix mini");
	openMenu();
	await screen.findByRole("menu");
	expect(screen.queryByRole("note")).toBeNull();
});

it("links to the Reddit community above the other navigation items", async () => {
	await setup();
	openMenu();
	const labels = (await screen.findAllByRole("menuitem")).map(
		(item) => item.textContent,
	);
	expect(labels.some((label) => label?.startsWith("Garbuix"))).toBe(false);
	expect(labels.indexOf("Comunitat de Reddit")).toBe(
		labels.indexOf("Historial") - 1,
	);
	const link = screen.getByRole("menuitem", { name: "Comunitat de Reddit" });
	expect(link.getAttribute("href")).toBe("https://www.reddit.com/r/garbuix");
	expect(link.getAttribute("target")).toBe("_blank");
});

it.each(["/mini", "/quadrat", "/sillabes"])(
	"offers preferences without Reddit on %s",
	async (path) => {
		const router = await setup(path);
		openMenu();
		await screen.findByRole("menuitem", { name: "Historial" });
		expect(
			screen
				.getByRole("menuitem", { name: "Preferències" })
				.getAttribute("href"),
		).toBe(`/preferencies?joc=${path.slice(1)}`);
		expect(
			screen.queryByRole("menuitem", { name: "Comunitat de Reddit" }),
		).toBeNull();
		fireEvent.click(screen.getByRole("menuitem", { name: "Preferències" }));
		await screen.findByRole("heading", { name: "Preferències" });
		fireEvent.click(screen.getByRole("button", { name: "Tornar" }));
		await waitFor(() => expect(router.state.location.pathname).toBe(path));
		expect(router.history.location.state.__TSR_index).toBe(0);
	},
);

it("keeps Quadrat sharing in the header of its puzzle while a completed board publishes it", async () => {
	const router = await setup("/quadrat");
	const onShare = vi.fn();
	function Publisher() {
		usePublishGameShare("quadrat", onShare);
		return null;
	}
	const share = () =>
		screen.queryByRole("button", { name: "Compartir resultat" });
	expect(share()).toBeNull();
	const board = render(<Publisher />);
	const button = screen.getByRole("button", { name: "Compartir resultat" });
	fireEvent.click(button);
	expect(onShare).toHaveBeenCalledWith(button);
	await act(async () => router.navigate({ to: "/quadrat/dies-anteriors" }));
	expect(share()).toBeNull();
	await act(async () => router.navigate({ to: "/quadrat" }));
	expect(share()).toBeTruthy();
	board.unmount();
	expect(share()).toBeNull();
});

it.each(["/", "/mini", "/sillabes", "/quadrat"])(
	"keeps the profile link exclusive to Classic and sign-out reachable from %s",
	async (path) => {
		await setup(path, true);
		fireEvent.pointerDown(
			screen.getByRole("button", { name: "Obrir el menú de Joana" }),
			{ button: 0, ctrlKey: false, pointerType: "mouse" },
		);
		await screen.findByRole("menuitem", { name: "Preferències" });
		expect(
			Boolean(screen.queryByRole("menuitem", { name: "Obrir el perfil" })),
		).toBe(path === "/");
		expect(
			Boolean(screen.queryByRole("menuitem", { name: "Tancar sessió" })),
		).toBe(path !== "/");
	},
);

it.each(["/", "/mini", "/sillabes", "/quadrat"])(
	"shows four games in order and marks only the current game on %s",
	async (path) => {
		const router = await setup(path);
		const trigger = screen.getByRole("button", { name: /^Canvia de joc/ });
		fireEvent.keyDown(trigger, { key: "ArrowDown" });
		const items = await screen.findAllByRole("menuitem");
		expect(items.map((i) => i.textContent)).toEqual([
			"Garbuix!",
			"Garbuix quadrat",
			"Garbuix mini",
			"Garbuix síl·labes",
		]);
		const current = items.filter(
			(i) => i.getAttribute("aria-current") === "page",
		);
		expect(current.map((i) => i.getAttribute("href"))).toEqual([path]);
		fireEvent.click(current[0]);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
		expect(router.history.length).toBe(1);
	},
);
