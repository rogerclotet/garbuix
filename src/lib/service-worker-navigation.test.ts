import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, expect, test, vi } from "vitest";

const source = readFileSync("public/sw.js", "utf8");

function launch(path = "/?__garbuix_launch=1") {
	vi.useFakeTimers();
	const request = {
		method: "GET",
		mode: "navigate",
		url: new URL(path, "https://garbuix.app").href,
		headers: new Headers(),
		signal: new AbortController().signal,
	};
	const match = vi.fn<(key: unknown) => Promise<Response | undefined>>();
	const staticMatch = vi.fn();
	const put = vi.fn();
	const fetch = vi.fn<typeof globalThis.fetch>(
		(_, options) =>
			new Promise((_, reject) => {
				options?.signal?.addEventListener("abort", () =>
					reject(new Error("aborted")),
				);
			}),
	);
	let onFetch!: (event: unknown) => void;
	runInNewContext(source, {
		self: {
			location: new URL("/sw.js?v=test", request.url),
			addEventListener(type: string, handler: typeof onFetch) {
				if (type === "fetch") onFetch = handler;
			},
		},
		URL,
		Request,
		Response,
		AbortSignal,
		AbortController,
		setTimeout,
		clearTimeout,
		fetch,
		caches: {
			match,
			open: async () => ({ match: staticMatch, put, keys: async () => [] }),
		},
	});
	const pending: Promise<unknown>[] = [];
	const navigate = (
		next = request,
		clientId = "",
		resultingClientId = "shell-client",
	) =>
		new Promise<Response>((resolve) => {
			onFetch({
				request: next,
				clientId,
				resultingClientId,
				respondWith: resolve,
				waitUntil: (work: Promise<unknown>) => pending.push(work),
			});
		});
	return { navigate, request, fetch, match, staticMatch, put, pending };
}

afterEach(() => {
	vi.useRealTimers();
});

test("a fast response skips the shell entirely", async () => {
	const { navigate, staticMatch, fetch } = launch("/");
	const live = new Response("game");
	fetch.mockResolvedValueOnce(live);
	expect(await navigate()).toBe(live);
	await vi.advanceTimersByTimeAsync(250);
	expect(staticMatch).not.toHaveBeenCalled();
	expect(fetch).toHaveBeenCalledTimes(1);
});

test.each(["/", "/mini", "/sillabes", "/quadrat"])(
	"shows the shell after 250ms and reuses the pending request for %s",
	async (path) => {
		const { navigate, request, staticMatch, fetch } = launch(path);
		const shell = new Response("shell");
		staticMatch.mockResolvedValueOnce(shell);
		let finish!: (response: Response) => void;
		fetch.mockReturnValueOnce(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		const first = navigate();
		await vi.advanceTimersByTimeAsync(249);
		expect(staticMatch).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(await first).toBe(shell);
		expect(staticMatch).toHaveBeenCalledWith("/launch.html");
		const next = navigate(
			{ ...request, url: `${request.url}?__garbuix_launch=1` },
			"shell-client",
		);
		const live = new Response("live");
		finish(live);
		expect(await next).toBe(live);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
	},
);

test("another tab cannot claim the pending page", async () => {
	const { navigate, request, staticMatch, fetch } = launch("/");
	staticMatch.mockResolvedValueOnce(new Response("shell"));
	const first = navigate();
	await vi.advanceTimersByTimeAsync(250);
	await first;
	const other = new Response("other tab");
	fetch.mockResolvedValueOnce(other);
	const target = { ...request, url: `${request.url}?__garbuix_launch=1` };
	expect(await navigate(target, "other-client")).toBe(other);
	expect(fetch).toHaveBeenCalledTimes(2);
});

test("the shell replaces itself with one fresh, authenticated game request", async () => {
	vi.useFakeTimers();
	const html = readFileSync("public/launch.html", "utf8");
	const script = html.split("<script>").at(-1)?.split("</script>")[0];
	if (!script) throw new Error("Missing launch script");
	const replace = vi.fn();
	runInNewContext(script, {
		location: { pathname: "/mini", hash: "#game", replace },
		document: { querySelector: () => ({ addEventListener: vi.fn() }) },
		setTimeout,
		requestAnimationFrame: (paint: () => void) => paint(),
	});
	expect(replace).toHaveBeenCalledExactlyOnceWith("?__garbuix_launch=1#game");
	const { navigate, fetch, staticMatch } = launch(
		`/mini${replace.mock.calls[0][0]}`,
	);
	const live = new Response("live");
	fetch.mockResolvedValueOnce(live);
	expect(await navigate()).toBe(live);
	expect(staticMatch).not.toHaveBeenCalled();
	expect(fetch).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			url: "https://garbuix.app/mini",
			credentials: "include",
		}),
		expect.anything(),
	);
});

test.each(["/preferencies", "/?code=callback", "/mini?date=2026-01-01"])(
	"preserves %s without a shell",
	async (path) => {
		const { navigate, staticMatch, request, fetch } = launch(path);
		const live = new Response("live");
		fetch.mockResolvedValueOnce(live);
		expect(await navigate()).toBe(live);
		expect(staticMatch).not.toHaveBeenCalled();
		expect(fetch.mock.calls[0][0]).toBe(request);
	},
);

test("a missing shell falls through to the game", async () => {
	const { navigate, fetch } = launch("/");
	const live = new Response("live");
	fetch.mockReturnValueOnce(
		new Promise((resolve) => setTimeout(() => resolve(live), 500)),
	);
	const response = navigate();
	await vi.advanceTimersByTimeAsync(500);
	expect(await response).toBe(live);
});

test("a stalled launch falls back to the saved page", async () => {
	const { navigate, match, fetch } = launch();
	const saved = new Response("saved");
	match.mockResolvedValueOnce(saved);
	const response = navigate();
	await vi.advanceTimersByTimeAsync(5_000);
	expect(match).toHaveBeenCalledWith(
		expect.objectContaining({ url: "https://garbuix.app/" }),
	);
	expect(await response).toBe(saved);
	expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
});

test("a stalled launch without a saved page offers the offline page", async () => {
	const { navigate, match } = launch();
	const offline = new Response("retry");
	match.mockResolvedValueOnce(undefined).mockResolvedValueOnce(offline);
	const response = navigate();
	await vi.advanceTimersByTimeAsync(5_000);
	expect(match).toHaveBeenLastCalledWith("/offline.html");
	expect(await response).toBe(offline);
});

test("a live response wins and the deadline cannot abort its body", async () => {
	const { navigate, match, fetch, put, pending } = launch();
	const live = new Response("live");
	fetch.mockResolvedValueOnce(live);
	expect(await navigate()).toBe(live);
	await Promise.all(pending);
	await vi.advanceTimersByTimeAsync(5_000);
	expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(false);
	expect(match).not.toHaveBeenCalled();
	expect(put).toHaveBeenCalledWith(
		expect.objectContaining({ url: "https://garbuix.app/" }),
		expect.any(Response),
	);
});

test("an offline launch uses the saved page immediately", async () => {
	const { navigate, match, fetch } = launch();
	const saved = new Response("saved");
	fetch.mockRejectedValueOnce(new TypeError("offline"));
	match.mockResolvedValueOnce(saved);
	expect(await navigate()).toBe(saved);
	expect(vi.getTimerCount()).toBe(0);
});
