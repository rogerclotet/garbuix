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
beforeEach(() => {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.restoreAllMocks();
});

async function setup(initialEntry = "/", signedIn = false, onLoad = () => {}) {
	const root = createRootRoute({
		loader: () => {
			onLoad();
			return { sessionUser: signedIn ? { name: "Joana" } : null };
		},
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
			"/sobre-el-joc",
		].map((path) => createRoute({ getParentRoute: () => root, path })),
	);
	const history = createMemoryHistory({ initialEntries: [initialEntry] });
	const router = createRouter({ routeTree, history });
	render(<RouterProvider router={router} />);
	await screen.findByRole("button", { name: /^Obrir el menú/, hidden: true });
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

it("keeps all game switches in one entry", async () => {
	const router = await setup();
	for (const name of [
		"Garbuix quadrat",
		"Garbuix mini",
		"Garbuix síl·labes",
		"Garbuix!",
	]) {
		await switchGame(name);
		await screen.findByRole("button", { name: `Canvia de joc, ${name}` });
		expect(router.history.length).toBe(1);
	}
});

it("falls back to the owning game from a direct history link", async () => {
	const router = await setup("/mini/dies-anteriors");
	fireEvent.click(screen.getByRole("button", { name: "Tornar" }));
	await waitFor(() => expect(router.state.location.pathname).toBe("/mini"));
	expect(router.history.length).toBe(1);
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

it("returns one page at a time after a reload and supports Forward", async () => {
	const router = await setup("/mini");
	await act(async () => router.navigate({ to: "/mini/dies-anteriors" }));
	await act(async () =>
		router.navigate({ to: "/preferencies", search: { joc: "mini" } }),
	);
	cleanup();
	const reloaded = createRouter({
		routeTree: router.routeTree,
		history: router.history,
	});
	render(<RouterProvider router={reloaded} />);
	fireEvent.click(await screen.findByRole("button", { name: "Tornar" }));
	await waitFor(() =>
		expect(reloaded.state.location.pathname).toBe("/mini/dies-anteriors"),
	);
	await act(async () => reloaded.history.back());
	await waitFor(() => expect(reloaded.state.location.pathname).toBe("/mini"));
	await act(async () => reloaded.history.forward());
	await waitFor(() =>
		expect(reloaded.state.location.pathname).toBe("/mini/dies-anteriors"),
	);
});

it("keeps the game context on About without offering game switches", async () => {
	await setup("/mini");
	openMenu();
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Sobre el joc" }),
	);
	await screen.findByRole("button", { name: "Tornar" });
	openMenu();
	expect(
		(await screen.findByRole("menuitem", { name: "Historial" })).getAttribute(
			"href",
		),
	).toBe("/mini/dies-anteriors");
	expect(screen.queryByText("Altres jocs")).toBeNull();
});

function openMenu() {
	fireEvent.pointerDown(screen.getByRole("button", { name: "Obrir el menú" }), {
		button: 0,
		ctrlKey: false,
		pointerType: "mouse",
	});
}

it.each([
	["/", "/"],
	["/mini", "/mini"],
	["/quadrat", "/quadrat"],
	["/sillabes", "/sillabes"],
])(
	"links to the three other games in the user menu on %s",
	async (path, current) => {
		await setup(path);
		openMenu();
		await screen.findByText("Altres jocs");
		const links = screen.getAllByRole("menuitem", { name: /^Garbuix/ });
		expect(links.map((link) => link.getAttribute("href"))).toEqual(
			["/", "/quadrat", "/mini", "/sillabes"].filter(
				(route) => route !== current,
			),
		);
	},
);

it("replaces the game through the user menu", async () => {
	const router = await setup();
	openMenu();
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Garbuix mini" }),
	);
	await waitFor(() => expect(router.state.location.pathname).toBe("/mini"));
	expect(router.history.length).toBe(1);
	openMenu();
	fireEvent.click(await screen.findByRole("menuitem", { name: "Garbuix!" }));
	await waitFor(() => expect(router.state.location.pathname).toBe("/"));
	expect(router.history.location.state.__TSR_index).toBe(0);
	expect(screen.queryByRole("menu")).toBeNull();
});

it("links to the Reddit community above the other navigation items", async () => {
	await setup();
	openMenu();
	const labels = (await screen.findAllByRole("menuitem")).map(
		(item) => item.textContent,
	);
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

function QuadratSharePublisher({
	onShare,
}: {
	onShare: (trigger: HTMLElement | null) => void;
}) {
	usePublishGameShare("quadrat", onShare);
	return null;
}

it("keeps Quadrat sharing in the header of its puzzle while a completed board publishes it", async () => {
	const router = await setup("/quadrat");
	const onShare = vi.fn();
	const share = () =>
		screen.queryByRole("button", { name: "Compartir resultat" });
	expect(share()).toBeNull();
	const board = render(<QuadratSharePublisher onShare={onShare} />);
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

it("dismisses help before leaving a secondary page", async () => {
	const router = await setup("/mini");
	await act(async () => router.navigate({ to: "/mini/dies-anteriors" }));
	openMenu();
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Com s'hi juga" }),
	);
	await screen.findByRole("alertdialog", { name: /Garbuixmini/ });
	await act(async () => router.history.back());
	await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
	expect(router.state.location.pathname).toBe("/mini/dies-anteriors");
	fireEvent.click(screen.getByRole("button", { name: "Tornar" }));
	await waitFor(() => expect(router.state.location.pathname).toBe("/mini"));
});

it("dismisses the leaderboard on Back without reloading page data", async () => {
	const onLoad = vi.fn();
	const router = await setup("/", false, onLoad);
	fireEvent.click(screen.getByRole("button", { name: "Classificació" }));
	await screen.findByRole("dialog", { name: "Classificació" });
	await act(async () => router.history.back());
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(router.history.canGoBack()).toBe(false);
	expect(onLoad).toHaveBeenCalledOnce();
});

it("replaces Quadrat help with the tutorial so one Back returns to play", async () => {
	const router = await setup("/quadrat");
	openMenu();
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Com s'hi juga" }),
	);
	fireEvent.click(
		await screen.findByRole("button", { name: "Fes el tutorial" }),
	);
	await screen.findByRole("dialog");
	expect(router.history.length).toBe(2);
	await act(async () => router.history.back());
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(screen.queryByRole("alertdialog")).toBeNull();
	expect(router.history.canGoBack()).toBe(false);
});

it("closes a direct leaderboard link in place", async () => {
	const router = await setup("/#classificacio");
	await screen.findByRole("dialog", { name: "Classificació" });
	fireEvent.click(screen.getByRole("button", { name: "Tancar" }));
	await waitFor(() => expect(router.state.location.href).toBe("/"));
	expect(router.history.length).toBe(1);
});

it.each([
	["iPhone", "Obrir com a app web"],
	["Android", "Instal·la i crea una drecera"],
])(
	"reopens installation help after the daily prompt was seen on %s",
	async (device, step) => {
		vi.spyOn(navigator, "userAgent", "get").mockReturnValue(device);
		localStorage.setItem("garbuix-install-prompt-v1", "1");
		await setup();
		for (let i = 0; i < 2; i++) {
			openMenu();
			fireEvent.click(
				await screen.findByRole("menuitem", { name: "Instal·la Garbuix!" }),
			);
			expect(await screen.findByText(step)).toBeTruthy();
			fireEvent.click(screen.getByRole("button", { name: "Entesos" }));
		}
	},
);
