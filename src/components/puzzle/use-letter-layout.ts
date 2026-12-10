import { useEffect, useState } from "react";
import {
	DEFAULT_LETTER_LAYOUT,
	getLetterLayout,
	type LetterLayout,
} from "@/lib/anon-identity";
import type { PuzzleKeypadLayout } from "./puzzle-controls";
import { useIsDesktopLayout } from "./use-is-desktop-layout";

// The letters arrangement the player chose in /preferencies, adjusted to what
// the current screen can hold.
export function useLetterLayout(): PuzzleKeypadLayout {
	const isDesktopLayout = useIsDesktopLayout();
	const [letterLayout, setLetterLayout] = useState<LetterLayout | null>(null);
	useEffect(() => {
		setLetterLayout(getLetterLayout());
	}, []);

	// Use the original grid markup until the browser has reported its viewport
	// and saved preference.
	if (letterLayout === null) return DEFAULT_LETTER_LAYOUT;

	return letterLayout === "grid" && !isDesktopLayout
		? "mobile-grid"
		: letterLayout;
}
