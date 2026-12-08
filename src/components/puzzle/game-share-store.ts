import { useEffect, useSyncExternalStore } from "react";
import type { GameMode } from "@/lib/use-rendered-route";

// The header lives above the route outlet. Each board publishes its share
// action while that action is available on screen.

type GameShareAction = {
	game: GameMode;
	onShare: (trigger: HTMLButtonElement) => void;
};

let action: GameShareAction | null = null;
const listeners = new Set<() => void>();

function emit() {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function usePublishGameShare(
	game: GameMode,
	onShare: GameShareAction["onShare"] | null,
) {
	useEffect(() => {
		if (!onShare) return;
		const published = { game, onShare };
		action = published;
		emit();
		return () => {
			if (action !== published) return;
			action = null;
			emit();
		};
	}, [game, onShare]);
}

export function useGameShareAction() {
	return useSyncExternalStore(
		subscribe,
		() => action,
		() => null,
	);
}
