import { CircleHelp, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const PROMPT_DURATION_MS = 20_000;

function remainingPromptTime(key: string, hasSeenTutorial: () => boolean) {
	try {
		if (hasSeenTutorial()) return 0;
		const now = Date.now();
		const stored = window.localStorage.getItem(key);
		const deadline = stored === null ? Number.NaN : Number(stored);
		if (Number.isFinite(deadline)) return deadline - now;
		window.localStorage.setItem(key, String(now + PROMPT_DURATION_MS));
	} catch {
		// Still show a timed prompt if browser storage is unavailable.
	}
	return PROMPT_DURATION_MS;
}

function rememberPromptClosed(key: string) {
	try {
		window.localStorage.setItem(key, "0");
	} catch {
		// The prompt can still be closed for this visit.
	}
}

export function PuzzleTutorialPrompt({
	game,
	hasSeenTutorial,
	tutorialOpen = false,
	onClick,
}: {
	game: "regular" | "quadrat";
	hasSeenTutorial: () => boolean;
	tutorialOpen?: boolean;
	onClick: () => void;
}) {
	const storageKey = `garbuix-tutorial-prompt-v1:${game}`;
	const [offered, setOffered] = useState(false);
	const [hasFocus, setHasFocus] = useState(false);
	const [hovered, setHovered] = useState(false);

	useEffect(() => {
		if (tutorialOpen) {
			rememberPromptClosed(storageKey);
			setOffered(false);
			setHasFocus(false);
			setHovered(false);
			return;
		}

		const remaining = remainingPromptTime(storageKey, hasSeenTutorial);
		setOffered(remaining > 0);
		if (remaining <= 0) return;
		const timeout = window.setTimeout(() => setOffered(false), remaining);
		return () => window.clearTimeout(timeout);
	}, [hasSeenTutorial, storageKey, tutorialOpen]);

	function dismiss() {
		rememberPromptClosed(storageKey);
		setOffered(false);
		setHasFocus(false);
		setHovered(false);
	}

	if (tutorialOpen || (!offered && !hasFocus && !hovered)) return null;

	return (
		<fieldset
			aria-label="Tutorial"
			className="absolute top-full right-0 z-20 mt-2 flex items-center rounded-full border border-border bg-popover p-0 font-ui shadow-md"
			onFocus={() => setHasFocus(true)}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget))
					setHasFocus(false);
			}}
			onPointerEnter={(event) => setHovered(event.pointerType === "mouse")}
			onPointerLeave={() => setHovered(false)}
		>
			<Button
				type="button"
				variant="ghost"
				className="h-11 gap-1.5 rounded-l-full rounded-r-none pr-1.5 pl-2.5 text-xs font-semibold text-primary touch-manipulation hover:bg-primary/10 hover:text-primary"
				aria-haspopup="dialog"
				onClick={() => {
					dismiss();
					onClick();
				}}
			>
				<CircleHelp className="size-4" aria-hidden />
				Com s'hi juga
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="icon"
				className="h-11 w-11 rounded-l-none rounded-r-full text-muted-foreground touch-manipulation hover:bg-primary/10"
				aria-label="Amaga el suggeriment del tutorial"
				onClick={dismiss}
			>
				<X className="size-4" aria-hidden />
			</Button>
		</fieldset>
	);
}
