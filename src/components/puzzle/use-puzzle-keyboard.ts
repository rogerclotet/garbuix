import {
	type ComponentPropsWithRef,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import { getGuessKeyboardAction } from "@/lib/puzzle-helpers";
import { normalizeWord } from "@/lib/puzzle-text";

function hasOpenOverlay() {
	return (
		document.querySelector(
			'[role="dialog"], [role="alertdialog"], [role="menu"]',
		) !== null
	);
}

function filterGuess(value: string, letters: string[]): string {
	let guess = "";
	for (const character of normalizeWord(value)) {
		const action = getGuessKeyboardAction(character, letters);
		if (action?.type === "append_letter") guess += action.letter;
	}
	return guess;
}

// The game owns unmodified typing on the page. Dialogs, editors and focused
// controls keep their native keyboard behavior. The tutorial handles its own
// keys inside its dialog and deliberately does not use this global listener.
export function usePuzzleKeyboard({
	enabled,
	letters,
	guess,
	minimumGuessLength,
	maximumGuessLength,
	focusOnKeyboardEdit = false,
	isBusy,
	onGuessChange,
	onLetter,
	onBackspace,
	onSubmit,
}: {
	enabled: boolean;
	letters: string[];
	guess: string;
	minimumGuessLength: number;
	maximumGuessLength?: number;
	focusOnKeyboardEdit?: boolean;
	isBusy?: () => boolean;
	onGuessChange: (guess: string) => void;
	onLetter: (letter: string) => void;
	onBackspace: () => void;
	onSubmit: () => void;
}): ComponentPropsWithRef<"input"> {
	const inputRef = useRef<HTMLInputElement>(null);
	const composing = useRef(false);
	const displayGuess = guess.toUpperCase();

	// A hidden caret can still move on clicks or arrow keys. Use native
	// beforeinput so paste and Backspace follow the same rule as typing.
	const attachInput = useCallback((input: HTMLInputElement | null) => {
		inputRef.current = input;
		if (!input) return;

		function moveToEnd() {
			if (
				!input ||
				composing.current ||
				!window.matchMedia?.("(pointer: fine)").matches
			)
				return;
			const end = input.value.length;
			if (input.selectionStart !== end) input.setSelectionRange(end, end);
		}

		input.addEventListener("beforeinput", moveToEnd);
		input.addEventListener("compositionstart", moveToEnd);
		return () => {
			input.removeEventListener("beforeinput", moveToEnd);
			input.removeEventListener("compositionstart", moveToEnd);
			inputRef.current = null;
		};
	}, []);

	// Let the browser keep its intermediate text while an IME or dead key is active.
	useLayoutEffect(() => {
		if (!enabled) composing.current = false;
		const input = inputRef.current;
		if (
			input &&
			!composing.current &&
			input.value.toUpperCase() !== displayGuess
		) {
			input.value = displayGuess;
		}
	}, [displayGuess, enabled]);

	useEffect(() => {
		if (
			enabled &&
			document.activeElement === document.body &&
			!hasOpenOverlay() &&
			!window.matchMedia?.("(pointer: coarse)").matches
		) {
			inputRef.current?.focus({ preventScroll: true });
		}
	}, [enabled]);

	useEffect(() => {
		if (!enabled) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || hasOpenOverlay()) return;
			const target = event.target;
			const typingInGuess = target === inputRef.current;
			if (!typingInGuess && target instanceof HTMLElement) {
				if (
					target.isContentEditable ||
					target.closest(
						"input, textarea, select, [contenteditable='true'], [role='textbox']",
					)
				)
					return;
				if (
					target.closest("button, a") &&
					(event.key === "Enter" || event.key === " " || event.code === "Space")
				)
					return;
			}
			if (event.key === "Dead" || event.key === "Process") {
				if (!typingInGuess) inputRef.current?.focus({ preventScroll: true });
				return;
			}
			if (
				event.metaKey ||
				event.ctrlKey ||
				event.altKey ||
				event.isComposing ||
				event.keyCode === 229 ||
				composing.current
			)
				return;
			const action = getGuessKeyboardAction(event.key, letters, event.code);
			if (!action || (typingInGuess && action.type !== "submit")) return;
			if (
				action.type === "submit" &&
				(event.repeat || guess.trim().length < minimumGuessLength)
			)
				return;
			if (action.type === "backspace" && guess.length === 0) return;
			event.preventDefault();
			if (isBusy?.()) return;
			// Once typing resumes, Enter and Space should follow the guess.
			if (
				focusOnKeyboardEdit &&
				action.type !== "submit" &&
				!window.matchMedia?.("(pointer: coarse)").matches
			) {
				inputRef.current?.focus({ preventScroll: true });
			}
			switch (action.type) {
				case "append_letter":
					onLetter(action.letter);
					break;
				case "backspace":
					onBackspace();
					break;
				case "submit":
					onSubmit();
					break;
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [
		enabled,
		letters,
		guess,
		minimumGuessLength,
		focusOnKeyboardEdit,
		isBusy,
		onLetter,
		onBackspace,
		onSubmit,
	]);

	function commitInput(input: HTMLInputElement) {
		const raw = input.value;
		const next = filterGuess(raw, letters);
		if (
			!enabled ||
			isBusy?.() ||
			hasOpenOverlay() ||
			(maximumGuessLength !== undefined && next.length > maximumGuessLength)
		) {
			input.value = displayGuess;
			return;
		}

		const displayNext = next.toUpperCase();
		if (raw.toUpperCase() !== displayNext) {
			const caret = filterGuess(
				raw.slice(0, input.selectionStart ?? raw.length),
				letters,
			).length;
			input.value = displayNext;
			input.setSelectionRange(caret, caret);
		}
		if (displayNext !== displayGuess) onGuessChange(next);
	}

	return {
		ref: attachInput,
		disabled: !enabled,
		defaultValue: displayGuess,
		onInput: (event) => {
			if (!composing.current && !event.nativeEvent.isComposing)
				commitInput(event.currentTarget);
		},
		onCompositionStart: () => {
			composing.current = true;
		},
		onCompositionEnd: (event) => {
			composing.current = false;
			commitInput(event.currentTarget);
		},
	};
}
