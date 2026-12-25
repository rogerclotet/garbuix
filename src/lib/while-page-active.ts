export function isPageActive() {
	return document.visibilityState === "visible" && document.hasFocus();
}

// Tear down synchronously before a background PWA can be suspended.
export function whilePageActive(start: () => () => void) {
	let cleanup: (() => void) | undefined;
	const stop = () => {
		cleanup?.();
		cleanup = undefined;
	};
	const sync = () => {
		if (isPageActive()) cleanup ??= start();
		else stop();
	};

	window.addEventListener("blur", stop);
	window.addEventListener("pagehide", stop);
	window.addEventListener("focus", sync);
	window.addEventListener("pageshow", sync);
	document.addEventListener("visibilitychange", sync);
	sync();

	return () => {
		window.removeEventListener("blur", stop);
		window.removeEventListener("pagehide", stop);
		window.removeEventListener("focus", sync);
		window.removeEventListener("pageshow", sync);
		document.removeEventListener("visibilitychange", sync);
		stop();
	};
}
