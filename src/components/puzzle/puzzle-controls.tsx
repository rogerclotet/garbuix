import { CornerDownLeft, Delete, Shuffle } from "lucide-react";
import type { CSSProperties, MouseEvent, PointerEvent } from "react";
import { useCallback } from "react";
import { PuzzleActionButton } from "@/components/puzzle/puzzle-action-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
	type GuessInputProps,
	PuzzleGuessDisplay,
} from "./puzzle-guess-display";
import { PuzzleHintButton } from "./puzzle-hint-button";
import type { PuzzleSubmitFeedback } from "./puzzle-types";

export const KEYPAD_FALLBACK_HEIGHT = "var(--keypad-initial-height)";

// The wheel's width in full-size keys. It stays the same however many letters
// the day has, so the panel around it never has to make room.
const CIRCLE_WHEEL_KEYS = 3.4;
// Distance between the centers of neighbouring letters, in key sizes. Six
// full-size keys land exactly on it: they sit 1.2 keys from the center, and
// neighbours on a hexagon are as far apart as the radius.
const CIRCLE_KEY_PITCH = 1.2;
const CIRCLE_FULL_SIZE_MAX_LETTERS = 6;

// How much the keys shrink so a wheel of more than six keeps both its width
// and the six-letter clearance between neighbours. With the keys on a circle
// of radius (wheel - key) / 2, neighbours are 2 * radius * sin(PI / count)
// apart; solving that for the pitch gives the key size.
function getCircleKeyScale(letterCount: number): number {
	if (letterCount <= CIRCLE_FULL_SIZE_MAX_LETTERS) {
		return 1;
	}

	const halfChord = Math.sin(Math.PI / letterCount);
	return (CIRCLE_WHEEL_KEYS * halfChord) / (CIRCLE_KEY_PITCH + halfChord);
}

// The grid holds six letters in three columns with the submit beside it. A
// seventh would open a third row and push the board up, so a longer keypad
// takes four columns and the submit closes its last row.
const GRID_SUBMIT_BESIDE_MAX_LETTERS = 6;

export type TutorialControlTarget =
	| { kind: "letter"; letter: string }
	| { kind: "submit" }
	| { kind: "hint" };

type PuzzleControlsProps = {
	canSubmit?: boolean;
	mini?: boolean;
	inline?: boolean;
	tutorialTarget?: TutorialControlTarget;
	aiClueMode: boolean;
	canUseHint: boolean;
	currentGuess: string;
	guessInput?: GuessInputProps;
	// The board above uses the measured height because keypad layouts vary.
	onHeightChange?: (height: number) => void;
	hintsUsed: number | null;
	isComplete: boolean;
	shuffledLetters: string[];
	onBackspace: () => void;
	onHint: () => void;
	onLetterClick: (letter: string) => void;
	onShuffle: () => void;
	onSubmitGuess: () => void;
	submitFeedback: PuzzleSubmitFeedback | null;
	runClickAction: (
		event: MouseEvent<HTMLButtonElement>,
		action: () => void,
	) => void;
	runPressAction: (
		event: PointerEvent<HTMLButtonElement>,
		action: () => void,
	) => void;
};

export function PuzzleControls({
	canSubmit,
	mini = false,
	inline = false,
	tutorialTarget,
	aiClueMode,
	canUseHint,
	currentGuess,
	guessInput,
	hintsUsed,
	isComplete,
	onHeightChange,
	shuffledLetters,
	onBackspace,
	onHint,
	onLetterClick,
	onShuffle,
	onSubmitGuess,
	submitFeedback,
	runClickAction,
	runPressAction,
}: PuzzleControlsProps) {
	// Measures the panel for as long as it is on screen. A finished puzzle
	// unmounts the keypad, and the cleanup hands its room back.
	const measurePanel = useCallback(
		(panel: HTMLDivElement | null) => {
			if (!onHeightChange || !panel) {
				return;
			}

			// The observer only answers after the first paint, which would draw
			// the board against the fallback height and move it a frame later.
			// React re-renders before painting when told the height from here.
			// A panel mounted inside a hidden subtree measures zero and keeps the
			// fallback until the observer sees it laid out.
			const { height } = panel.getBoundingClientRect();
			if (height > 0) {
				onHeightChange(height);
			}

			const observer = new ResizeObserver((entries) => {
				const entry = entries[0];
				if (!entry) return;
				onHeightChange(entry.borderBoxSize[0]?.blockSize ?? panel.offsetHeight);
			});

			observer.observe(panel);
			return () => {
				observer.disconnect();
				onHeightChange(0);
			};
		},
		[onHeightChange],
	);

	if (isComplete) {
		return null;
	}

	const circleKeyScale = getCircleKeyScale(shuffledLetters.length);
	const circleWheelSize = (CIRCLE_WHEEL_KEYS / circleKeyScale).toFixed(4);
	const circleRadius = (CIRCLE_WHEEL_KEYS / circleKeyScale - 1) / 2;
	// Keep every syllable at the same size, even after shuffling. Measure
	// against the actual key so the row and wheel can shrink independently.
	const longestLabel = Math.max(
		...shuffledLetters.map((letter) => letter.length),
	);
	const labelStyle =
		longestLabel > 1
			? { fontSize: `min(1em, 40cqi, ${90 / longestLabel}cqi)` }
			: undefined;

	const renderLetterButton = (letter: string, index: number) => {
		const angle = (index / shuffledLetters.length) * 2 * Math.PI - Math.PI / 2;
		const position = {
			"--key-x": (circleRadius * Math.cos(angle)).toFixed(4),
			"--key-y": (circleRadius * Math.sin(angle)).toFixed(4),
		} as CSSProperties;
		return (
			<Button
				key={`letter-${letter}`}
				data-slot="letter-key"
				variant="outline"
				size="lg"
				className={cn(
					"daily-pressable daily-pressable-key font-bold border border-border bg-background transition-all duration-100 touch-manipulation",
					labelStyle && "px-0 [container-type:inline-size]",
					tutorialTarget?.kind === "letter" &&
						tutorialTarget.letter === letter &&
						"ring-2 ring-primary ring-offset-4 ring-offset-background bg-primary/10",
				)}
				style={position}
				onPointerDown={(event) =>
					runPressAction(event, () => onLetterClick(letter))
				}
				onPointerUp={(event) =>
					runPressAction(event, () => onLetterClick(letter))
				}
				onClick={(event) => runClickAction(event, () => onLetterClick(letter))}
			>
				{labelStyle ? (
					<span style={labelStyle}>{letter.toUpperCase()}</span>
				) : (
					letter.toUpperCase()
				)}
			</Button>
		);
	};
	const submitButton = (
		<Button
			onPointerDown={(event) => runPressAction(event, onSubmitGuess)}
			onPointerUp={(event) => runPressAction(event, onSubmitGuess)}
			onClick={(event) => runClickAction(event, onSubmitGuess)}
			size="icon"
			className={cn(
				"daily-pressable daily-pressable-submit touch-manipulation",
				tutorialTarget?.kind === "submit" &&
					"ring-2 ring-primary ring-offset-4 ring-offset-background",
			)}
			disabled={
				canSubmit === undefined
					? currentGuess.length < (mini ? 3 : 4)
					: !canSubmit
			}
			aria-label="Comprovar"
		>
			<CornerDownLeft className="size-5" />
		</Button>
	);

	const backspaceButton = (
		<PuzzleActionButton
			compact
			onPointerDown={(event) => runPressAction(event, onBackspace)}
			onPointerUp={(event) => runPressAction(event, onBackspace)}
			onClick={(event) => runClickAction(event, onBackspace)}
			disabled={currentGuess.length === 0}
			aria-label="Esborrar"
			title="Esborrar"
		>
			<Delete className="size-5" />
			<span className="keypad-label">Esborrar</span>
		</PuzzleActionButton>
	);
	const hintsRemaining = hintsUsed === null ? "–" : 3 - hintsUsed;
	const hintButton = (
		<PuzzleHintButton
			canUseHint={canUseHint}
			label={mini ? "Pista" : `Pista (${hintsRemaining})`}
			compactLabel={mini ? "" : String(hintsRemaining)}
			description={
				mini
					? "Mantén premut per revelar una lletra. Pistes il·limitades."
					: aiClueMode
						? "Mantén premut per rebre una pista descriptiva"
						: "Mantén premut per revelar una lletra"
			}
			highlighted={tutorialTarget?.kind === "hint"}
			onHint={onHint}
		/>
	);
	const shuffleButton = (
		<PuzzleActionButton
			compact
			onPointerDown={(event) => runPressAction(event, onShuffle)}
			onPointerUp={(event) => runPressAction(event, onShuffle)}
			onClick={(event) => runClickAction(event, onShuffle)}
			aria-label="Barrejar"
			title="Barrejar"
		>
			<Shuffle className="size-5" />
			<span className="keypad-label">Barrejar</span>
		</PuzzleActionButton>
	);
	const actionButtons = (
		<>
			{backspaceButton}
			{hintButton}
			{shuffleButton}
		</>
	);
	const guessDisplay = (
		<PuzzleGuessDisplay
			currentGuess={currentGuess}
			guessInput={guessInput}
			submitFeedback={submitFeedback}
			mini={mini}
			className="keypad-guess"
		/>
	);

	return (
		<div
			ref={measurePanel}
			className={
				inline
					? "relative w-full"
					: "fixed right-0 bottom-0 left-0 z-40 touch-none overscroll-none lg:static lg:shrink-0 lg:overflow-visible lg:touch-auto lg:overscroll-auto"
			}
		>
			<div
				className={cn(
					"puzzle-keypad",
					!inline && "pb-[env(safe-area-inset-bottom)] lg:pb-0",
				)}
			>
				<div className="p-2 lg:px-0 lg:pt-2">
					<div className="keypad-body">
						{guessDisplay}
						<div
							className="keypad-keys"
							data-wide={
								shuffledLetters.length > GRID_SUBMIT_BESIDE_MAX_LETTERS
							}
							style={
								{
									"--key-columns": Math.ceil(shuffledLetters.length / 2),
									"--key-scale": circleKeyScale.toFixed(4),
									"--wheel-size": circleWheelSize,
								} as CSSProperties
							}
						>
							{shuffledLetters.map(renderLetterButton)}
							{submitButton}
						</div>
						<div className="keypad-actions">{actionButtons}</div>
					</div>
				</div>
			</div>
		</div>
	);
}
