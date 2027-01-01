// App-only updates refresh on launch or foreground return. Changing this worker
// also enables the in-session update prompt, reserved for hotfixes. This change
// lets clients running the previous update policy discover the new one.
// The `v` this worker is registered under tracks the worker and its precache,
// not the app release, so cache names now survive ordinary deploys instead of
// rotating on each one. See RUNTIME_CACHE_MAX_ENTRIES for the eviction that
// replaces that rotation.
const CACHE_VERSION =
	new URL(self.location.href).searchParams.get("v") ?? "dev";
const STATIC_CACHE = `paraules-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `paraules-runtime-${CACHE_VERSION}`;
const OFFLINE_FALLBACK_URL = "/offline.html";
const NAVIGATION_TIMEOUT_MS = 5_000;
const SHELL_DELAY_MS = 250;
const pendingLaunches = new Map();
const LAUNCH_URL = "/launch.html";
const GAME_PATHS = new Set(["/", "/mini", "/quadrat", "/sillabes"]);

const PRECACHE_URLS = [
	LAUNCH_URL,
	OFFLINE_FALLBACK_URL,
	"/manifest.json",
	"/icons/favicon-196.png",
	"/icons/apple-icon-120.png",
	"/icons/apple-icon-152.png",
	"/icons/apple-icon-167.png",
	"/icons/apple-icon-180.png",
	"/icons/manifest-icon-192.png",
	"/icons/manifest-icon-192.maskable.png",
	"/icons/manifest-icon-512.png",
	"/icons/manifest-icon-512.maskable.png",
];

const CACHEABLE_DESTINATIONS = new Set([
	"style",
	"script",
	"worker",
	"font",
	"image",
	"manifest",
]);

// Without per-release cache rotation the runtime cache would keep every hashed
// bundle ever shipped. Cache.keys() yields insertion order and a re-put moves an
// entry to the end, so dropping from the front evicts the least recently written.
const RUNTIME_CACHE_MAX_ENTRIES = 200;

async function trimRuntimeCache(cache) {
	const keys = await cache.keys();
	const overflow = keys.length - RUNTIME_CACHE_MAX_ENTRIES;

	if (overflow <= 0) {
		return;
	}

	await Promise.all(keys.slice(0, overflow).map((key) => cache.delete(key)));
}

async function putInRuntimeCache(cache, request, response) {
	await cache.put(request, response);
	await trimRuntimeCache(cache);
}

function isCacheableAssetRequest(request, url) {
	if (CACHEABLE_DESTINATIONS.has(request.destination)) {
		return true;
	}

	return (
		url.pathname === "/favicon.ico" ||
		url.pathname === "/manifest.json" ||
		url.pathname.startsWith("/icons/")
	);
}

function shouldCacheResponse(response) {
	return response.ok || response.type === "opaque";
}

function isEventStreamRequest(request) {
	return (request.headers.get("accept") ?? "").includes("text/event-stream");
}

// Serve the cached copy immediately, then refresh it in the background. A plain
// cache-first strategy pins every unhashed URL to whatever body was cached
// first, for as long as the cache name lives.
async function staleWhileRevalidate(event, request) {
	const cache = await caches.open(RUNTIME_CACHE);
	const cached = await cache.match(request);

	const revalidation = fetch(request).then((response) => {
		if (shouldCacheResponse(response)) {
			const copy = response.clone();
			// A failed write (quota, eviction) must not fail the request itself.
			event.waitUntil(putInRuntimeCache(cache, request, copy).catch(() => {}));
		}

		return response;
	});

	if (!cached) {
		return revalidation;
	}

	// A failed refresh just leaves the previous entry in place.
	event.waitUntil(revalidation.catch(() => {}));
	return cached;
}

// A connection can stall without going offline, leaving the installed app on
// its launch screen. Bound the wait for headers, then let the body stream.
async function fetchNavigation(request) {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), NAVIGATION_TIMEOUT_MS);
	try {
		return await fetch(request, {
			signal:
				AbortSignal.any?.([request.signal, controller.signal]) ??
				controller.signal,
		});
	} finally {
		clearTimeout(timeout);
	}
}

async function navigate(event, request, url) {
	if (!GAME_PATHS.has(url.pathname)) return loadPage(event, request);
	if (url.search === "?__garbuix_launch=1") {
		// Only the shell that started this request can consume its response.
		const id = event.replacesClientId || event.clientId;
		const pending = pendingLaunches.get(id);
		if (pending?.path === url.pathname) {
			pendingLaunches.delete(id);
			clearTimeout(pending.expiry);
			return pending.page;
		}

		// Manual retry, expired entry or worker restart.
		url.search = "";
		url.hash = "";
		return loadPage(
			event,
			new Request(url, {
				headers: request.headers,
				credentials: "include",
				signal: request.signal,
			}),
		);
	}

	const page = loadPage(event, request);
	if (url.search) return page;

	// Race the whole shell lookup so slow cache storage never delays the page.
	let timer;
	const delayedShell = new Promise((resolve) => {
		timer = setTimeout(resolve, SHELL_DELAY_MS);
	}).then(async () => {
		try {
			const cache = await caches.open(STATIC_CACHE);
			return { shell: await cache.match(LAUNCH_URL) };
		} catch {
			return { shell: undefined };
		}
	});
	const result = await Promise.race([page, delayedShell]).finally(() =>
		clearTimeout(timer),
	);
	if (!("shell" in result)) return result;
	if (!result.shell) return page;

	// Keep the original fetch alive across the replacement navigation, even
	// if the network settles before the shell gets its first frame.
	const id = event.resultingClientId;
	event.waitUntil(page.then(() => undefined));
	// Without a client ID the shell must make its own authenticated request.
	if (!id) return result.shell;
	pendingLaunches.set(id, {
		path: url.pathname,
		page,
		expiry: setTimeout(
			() => pendingLaunches.delete(id),
			NAVIGATION_TIMEOUT_MS + 1000,
		),
	});
	return result.shell;
}

async function loadPage(event, request) {
	let response;
	try {
		response = await fetchNavigation(request);
	} catch {
		return (
			(await caches.match(request)) ||
			(await caches.match(OFFLINE_FALLBACK_URL)) ||
			new Response("Offline", { status: 503 })
		);
	}

	if (shouldCacheResponse(response)) {
		const copy = response.clone();
		event.waitUntil(
			caches
				.open(RUNTIME_CACHE)
				.then((cache) => putInRuntimeCache(cache, request, copy))
				.catch(() => {}),
		);
	}
	return response;
}

// Precached entries are served without revalidation for as long as this worker
// lives, so they must come from the network: a copy the HTTP cache still deems
// fresh would pin the previous release's manifest or icon to the new worker.
self.addEventListener("install", (event) => {
	event.waitUntil(
		caches
			.open(STATIC_CACHE)
			.then((cache) =>
				cache.addAll(
					PRECACHE_URLS.map((url) => new Request(url, { cache: "reload" })),
				),
			),
	);
});

self.addEventListener("message", (event) => {
	if (event.data?.type === "SKIP_WAITING") {
		self.skipWaiting();
	}
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		Promise.all([
			self.clients.claim(),
			caches
				.keys()
				.then((keys) =>
					Promise.all(
						keys
							.filter((key) => key !== STATIC_CACHE && key !== RUNTIME_CACHE)
							.map((key) => caches.delete(key)),
					),
				),
		]),
	);
});

self.addEventListener("fetch", (event) => {
	const { request } = event;

	if (request.method !== "GET") {
		return;
	}

	const url = new URL(request.url);
	if (url.origin !== self.location.origin) {
		return;
	}

	// Never proxy a server-sent event stream. The browser is free to terminate an
	// idle worker mid-stream, and any abort surfaces as an opaque "ServiceWorker
	// intercepted the request and encountered an unexpected error" instead of the
	// clean failure EventSource knows how to reconnect from.
	if (isEventStreamRequest(request)) {
		return;
	}

	if (url.pathname === "/version.json") {
		event.respondWith(fetch(request, { cache: "no-store" }));
		return;
	}

	if (url.pathname.startsWith("/api/")) {
		event.respondWith(fetch(request, { cache: "no-store" }));
		return;
	}

	if (request.mode === "navigate") {
		event.respondWith(navigate(event, request, url));
		return;
	}

	if (!isCacheableAssetRequest(request, url)) {
		return;
	}

	event.respondWith(
		caches.open(STATIC_CACHE).then(async (staticCache) => {
			// The precache is keyed by CACHE_VERSION and rotates with it, so those
			// entries need no revalidation.
			const precached = await staticCache.match(request);
			if (precached) {
				return precached;
			}

			return staleWhileRevalidate(event, request);
		}),
	);
});
