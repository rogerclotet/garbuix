// @vitest-environment jsdom
import * as Sentry from "@sentry/tanstackstart-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	lazyFn,
	RouterProvider,
} from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { minimizeSentryEvent } from "../../sentry-privacy";
import { RouterErrorComponent } from "./router-error";

const reload = vi.fn();
const error = new TypeError(
	"Failed to fetch dynamically imported module: https://garbuix.app/assets/classificacio-b2pi-xLG.js",
);

function renderError(failure: unknown = error) {
	return render(
		<StrictMode>
			<RouterErrorComponent error={failure} reset={() => {}} />
		</StrictMode>,
	);
}

beforeEach(() => {
	sessionStorage.clear();
	vi.stubGlobal(
		"window",
		Object.create(window, {
			location: { value: { ...window.location, reload } },
		}),
	);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

it("reloads a missing route bundle once, including under StrictMode", () => {
	renderError();
	expect(reload).toHaveBeenCalledTimes(1);

	// A second document with the same failed import must show the error.
	cleanup();
	renderError();
	expect(reload).toHaveBeenCalledTimes(1);
});

it("does not retry an import TanStack already reloaded for", () => {
	sessionStorage.setItem(`tanstack_router_reload:${error.message}`, "1");
	renderError();
	expect(reload).not.toHaveBeenCalled();
	expect(
		screen.getByRole("button", { name: "Recarrega la pàgina" }),
	).toBeTruthy();
});

it.each([
	"error loading dynamically imported module: https://garbuix.app/assets/route.js",
	"Importing a module script failed.",
	"Unable to preload CSS for /assets/route.css",
])("recovers the load error: %s", (message) => {
	renderError(new TypeError(message));
	expect(reload).toHaveBeenCalledTimes(1);
});

it("reports a caught route error to Sentry while keeping the recovery UI", async () => {
	const events: Sentry.ErrorEvent[] = [];
	const client = Sentry.init({
		dsn: "https://public@example.com/1",
		defaultIntegrations: false,
		beforeSend(event) {
			events.push(event);
			return null;
		},
	});
	try {
		renderError(new Error("Sentry route boundary test"));
		await Sentry.flush();
		expect(events).toHaveLength(1);
		expect(events[0]?.exception?.values?.[0]?.value).toBe(
			"Sentry route boundary test",
		);
		expect(screen.getByText("Hi ha hagut un error")).toBeDefined();
		expect(reload).not.toHaveBeenCalled();
	} finally {
		await client?.close();
		Sentry.getCurrentScope().setClient(undefined);
		Sentry.getGlobalScope().setClient(undefined);
	}
});

it("retries silently and reports only a bundle that still fails after reload", async () => {
	const events: Sentry.ErrorEvent[] = [];
	const client = Sentry.init({
		dsn: "https://public@example.com/1",
		defaultIntegrations: false,
		beforeSend(event, hint) {
			const filtered = minimizeSentryEvent(event, hint);
			if (filtered) events.push(filtered);
			return null;
		},
	});
	try {
		renderError(new TypeError(error.message));
		await Sentry.flush();
		expect(events).toHaveLength(0);
		expect(reload).toHaveBeenCalledTimes(1);

		cleanup();
		renderError(new TypeError(error.message));
		await Sentry.flush();
		expect(events).toHaveLength(1);
		expect(events[0]?.level).toBe("error");
		expect(events[0]?.exception?.values?.[0]?.value).toBe(error.message);
		expect(reload).toHaveBeenCalledTimes(1);
	} finally {
		await client?.close();
		Sentry.getCurrentScope().setClient(undefined);
		Sentry.getGlobalScope().setClient(undefined);
	}
});

it.each(["offline", "storage blocked"])(
	"does not report an initial bundle failure when %s",
	async (reason) => {
		if (reason === "offline") {
			vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
		} else {
			vi.stubGlobal("sessionStorage", {
				getItem: () => null,
				setItem: () => {
					throw new DOMException("Storage blocked", "SecurityError");
				},
			});
		}
		const events: Sentry.ErrorEvent[] = [];
		const client = Sentry.init({
			dsn: "https://public@example.com/1",
			defaultIntegrations: false,
			beforeSend(event) {
				events.push(event);
				return null;
			},
		});
		try {
			renderError(new TypeError(error.message));
			await Sentry.flush();
			expect(events).toHaveLength(0);
			expect(reload).not.toHaveBeenCalled();
			expect(
				screen.getByRole("button", {
					name:
						reason === "offline" ? "Torna-ho a provar" : "Recarrega la pàgina",
				}),
			).toBeTruthy();
		} finally {
			await client?.close();
		}
	},
);

it.each([null, "Route failed", { message: error.message }])(
	"shows a non-Error throw without reloading: %j",
	(failure) => {
		renderError(failure);
		expect(screen.getByText("Hi ha hagut un error")).toBeDefined();
		expect(reload).not.toHaveBeenCalled();
	},
);

it("offers a manual reload while offline", () => {
	vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
	renderError();
	expect(reload).not.toHaveBeenCalled();
	expect(screen.getByText("Sense connexió")).toBeDefined();
	fireEvent.click(screen.getByRole("button", { name: "Torna-ho a provar" }));
	expect(reload).toHaveBeenCalledTimes(1);
});

it("reloads a missing route bundle once the connection returns", () => {
	const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
	renderError();
	expect(reload).not.toHaveBeenCalled();
	onLine.mockReturnValue(true);
	fireEvent(window, new Event("online"));
	expect(reload).toHaveBeenCalledTimes(1);
});

it("reads a page's data again once the connection returns, without reporting it", async () => {
	const events: Sentry.ErrorEvent[] = [];
	const client = Sentry.init({
		dsn: "https://public@example.com/1",
		defaultIntegrations: false,
		beforeSend(event) {
			events.push(event);
			return null;
		},
	});
	try {
		let online = false;
		const loader = vi.fn(async () => {
			if (!online) throw new TypeError("Failed to fetch");
			return "Classificació d'avui";
		});
		const root = createRootRoute();
		const route = createRoute({
			getParentRoute: () => root,
			path: "/classificacio",
			loader,
			component: () => <p>{route.useLoaderData()}</p>,
		});
		const router = createRouter({
			routeTree: root.addChildren([route]),
			history: createMemoryHistory({ initialEntries: ["/classificacio"] }),
			defaultErrorComponent: RouterErrorComponent,
		});
		await router.load();
		render(<RouterProvider router={router} />);
		await screen.findByText("Sense connexió");
		await Sentry.flush();
		expect(events).toHaveLength(0);

		online = true;
		fireEvent(window, new Event("online"));
		await screen.findByText("Classificació d'avui");
		expect(reload).not.toHaveBeenCalled();
	} finally {
		await client?.close();
	}
});

it("recovers a failed split loader through the actual router error boundary", async () => {
	const root = createRootRoute();
	const route = createRoute({
		getParentRoute: () => root,
		path: "/classificacio",
		loader: lazyFn(async (): Promise<{ loader: () => void }> => {
			throw error;
		}, "loader"),
	});
	const router = createRouter({
		routeTree: root.addChildren([route]),
		history: createMemoryHistory({ initialEntries: ["/classificacio"] }),
		defaultErrorComponent: RouterErrorComponent,
	});
	await router.load();
	render(<RouterProvider router={router} />);
	await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
});
