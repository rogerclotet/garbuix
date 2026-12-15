import { CornerDownLeft, Delete, Shuffle } from "lucide-react";
import type { CSSProperties, MouseEvent, PointerEvent } from "react";
import { useCallback } from "react";
import { Button } from "@/components/ui/button";
import type { LetterLayout } from "@/lib/anon-identity";
import { cn } from "@/lib/utils";
import {
	type GuessInputProps,
	PuzzleGuessDisplay,
} from "./puzzle-guess-display";
import { PuzzleHintButton } from "./puzzle-hint-button";
import type { PuzzleSubmitFeedback } from "./puzzle-types";

// Room the pinned keypad claims until it has reported its real height (see
// onHeightChange). The panel reports as it mounts, so this is only painted
// when it mounts with no layout to measure, and only the board's size depends
// on it.
export const KEYPAD_FALLBACK_HEIGHT = "17rem";

// Circle layout: every size below is derived from this one clamp, set as the
// --circle-key custom property on the wheel, so the keys, the submit button,
// the wheel itself, and the letters' font size all scale together and in
// proportion at any screen width instead of jumping between fixed sizes at
// the sm/md breakpoints.
const CIRCLE_KEY_SIZE = "clamp(3.25rem, 2.5rem + 3vw, 4rem)";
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

export type PuzzleKeypadLayout = LetterLayout | "mobile-grid";

type PuzzleControlsProps = {
	canSubmit?: boolean;
	mini?: boolean;
	inline?: boolean;
	tutorialTarget?: TutorialControlTarget;
	aiClueMode: boolean;
	// How the letters are arranged, independent of where the panel sits.
	layout: PuzzleKeypadLayout;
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
	layout,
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

	const isCircle = layout === "circle";
	const isMobileGrid = layout === "mobile-grid";
	const submitClosesGrid =
		layout === "grid" &&
		shuffledLetters.length > GRID_SUBMIT_BESIDE_MAX_LETTERS;
	// The grid has room for the full-size key on any board; four columns only
	// reach it once the desktop side column is wide enough for them.
	const gridKeySizeClass = submitClosesGrid
		? "w-[3.25rem] h-[3.25rem] sm:w-14 sm:h-14 xl:w-16 xl:h-16"
		: "w-[3.25rem] h-[3.25rem] sm:w-14 sm:h-14 md:w-16 md:h-16";
	const keySizeClass = isMobileGrid
		? "aspect-square h-auto w-full px-0"
		: isCircle
			? "rounded-full"
			: gridKeySizeClass;
	const submitSizeClass = isMobileGrid
		? "h-full w-full rounded-xl"
		: isCircle
			? "rounded-full"
			: submitClosesGrid
				? `${gridKeySizeClass} rounded-lg sm:rounded-xl`
				: "w-14 h-14 sm:w-16 sm:h-16 rounded-lg sm:rounded-xl";
	const circleKeyScale = getCircleKeyScale(shuffledLetters.length);
	const circleWheelSize = (CIRCLE_WHEEL_KEYS / circleKeyScale).toFixed(4);
	const circleRadius = (CIRCLE_WHEEL_KEYS / circleKeyScale - 1) / 2;
	const keyStyle: CSSProperties | undefined = isCircle
		? {
				width: "var(--circle-key)",
				height: "var(--circle-key)",
				fontSize: "calc(var(--circle-key) * 0.4)",
			}
		: undefined;
	const submitStyle: CSSProperties | undefined = isCircle
		? {
				width: "calc(var(--circle-key) + 0.5rem)",
				height: "calc(var(--circle-key) + 0.5rem)",
			}
		: undefined;

	// Keep every syllable at the same size, even after shuffling. Measure
	// against the actual key so the row and wheel can shrink independently.
	const longestLabel = Math.max(
		...shuffledLetters.map((letter) => letter.length),
	);
	const labelStyle =
		longestLabel > 1
			? { fontSize: `min(1em, 40cqi, ${90 / longestLabel}cqi)` }
			: undefined;

	const renderLetterButton = (letter: string) => (
		<Button
			key={`letter-${letter}`}
			data-slot="letter-key"
			variant="outline"
			size="lg"
			className={cn(
				"daily-pressable daily-pressable-key font-bold border border-border bg-background transition-all duration-100 touch-manipulation",
				!isCircle && !isMobileGrid && "puzzle-cell",
				isMobileGrid ? "text-2xl" : !isCircle && "text-xl",
				keySizeClass,
				labelStyle && "px-0 [container-type:inline-size]",
				tutorialTarget?.kind === "letter" &&
					tutorialTarget.letter === letter &&
					"ring-2 ring-primary ring-offset-4 ring-offset-background bg-primary/10",
			)}
			style={keyStyle}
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

	const submitButton = (
		<Button
			onPointerDown={(event) => runPressAction(event, onSubmitGuess)}
			onPointerUp={(event) => runPressAction(event, onSubmitGuess)}
			onClick={(event) => runClickAction(event, onSubmitGuess)}
			size="icon"
			className={cn(
				"daily-pressable daily-pressable-submit touch-manipulation",
				submitSizeClass,
				tutorialTarget?.kind === "submit" &&
					"ring-2 ring-primary ring-offset-4 ring-offset-background",
			)}
			style={submitStyle}
			disabled={
				canSubmit === undefined
					? currentGuess.length < (mini ? 3 : 4)
					: !canSubmit
			}
			aria-label="Comprovar"
		>
			<CornerDownLeft className={isMobileGrid ? "size-6" : "h-5 w-5"} />
		</Button>
	);

	const actionClass = isMobileGrid
		? "h-full w-full bg-muted/50 px-0"
		: "gap-2 h-9 sm:h-10";
	const backspaceButton = (
		<Button
			variant={isMobileGrid ? "outline" : "ghost"}
			onPointerDown={(event) => runPressAction(event, onBackspace)}
			onPointerUp={(event) => runPressAction(event, onBackspace)}
			onClick={(event) => runClickAction(event, onBackspace)}
			className={cn(
				"daily-pressable daily-pressable-action touch-manipulation",
				actionClass,
			)}
			disabled={currentGuess.length === 0}
			aria-label={isMobileGrid ? "Esborrar" : undefined}
			title={isMobileGrid ? "Esborrar" : undefined}
		>
			<Delete className={isMobileGrid ? "size-5" : "w-4 h-4"} />
			{isMobileGrid ? null : "Esborrar"}
		</Button>
	);
	const hintsRemaining = hintsUsed === null ? "–" : 3 - hintsUsed;
	const hintButton = (
		<PuzzleHintButton
			canUseHint={canUseHint}
			label={mini ? "Pista" : `Pista (${hintsRemaining})`}
			compactLabel={
				isMobileGrid ? (mini ? "" : String(hintsRemaining)) : undefined
			}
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
		<Button
			variant={isMobileGrid ? "outline" : "ghost"}
			onPointerDown={(event) => runPressAction(event, onShuffle)}
			onPointerUp={(event) => runPressAction(event, onShuffle)}
			onClick={(event) => runClickAction(event, onShuffle)}
			className={cn(
				"daily-pressable daily-pressable-action touch-manipulation",
				actionClass,
			)}
			aria-label={isMobileGrid ? "Barrejar" : undefined}
			title={isMobileGrid ? "Barrejar" : undefined}
		>
			<Shuffle className={isMobileGrid ? "size-5" : "w-4 h-4"} />
			{isMobileGrid ? null : "Barrejar"}
		</Button>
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
			className={
				isMobileGrid
					? "h-full sm:h-full [&>div]:text-lg [&>div]:tracking-wide"
					: undefined
			}
		/>
	);

	// The keys for the wheel or the desktop and inline grid.
	const lettersLayout = isMobileGrid ? null : isCircle ? (
		<div
			className="relative shrink-0 overflow-visible"
			style={
				{
					"--circle-key": `calc(${CIRCLE_KEY_SIZE} * ${circleKeyScale.toFixed(4)})`,
					width: `calc(var(--circle-key) * ${circleWheelSize})`,
					height: `calc(var(--circle-key) * ${circleWheelSize})`,
				} as CSSProperties
			}
		>
			<div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
				{submitButton}
			</div>
			{shuffledLetters.map((letter, index) => {
				const angle =
					(index / shuffledLetters.length) * 2 * Math.PI - Math.PI / 2;
				const x = (circleRadius * Math.cos(angle)).toFixed(4);
				const y = (circleRadius * Math.sin(angle)).toFixed(4);
				return (
					<div
						key={`letter-${letter}`}
						className="absolute"
						style={{
							left: "50%",
							top: "50%",
							transform: `translate(calc(-50% + var(--circle-key) * ${x}), calc(-50% + var(--circle-key) * ${y}))`,
						}}
					>
						{renderLetterButton(letter)}
					</div>
				);
			})}
		</div>
	) : (
		<div
			className={cn(
				"grid gap-2 sm:gap-3",
				submitClosesGrid ? "grid-cols-4" : "grid-cols-3",
			)}
		>
			{shuffledLetters.map((letter) => renderLetterButton(letter))}
			{submitClosesGrid ? submitButton : null}
		</div>
	);

	const keypad = isMobileGrid ? null : isCircle ? (
		<div className="flex w-full items-center justify-center gap-4 overflow-visible sm:gap-6">
			<div className="flex flex-col-reverse gap-2 font-ui">{actionButtons}</div>
			{lettersLayout}
		</div>
	) : (
		<>
			<div className="flex items-center w-full gap-4 sm:gap-6 justify-evenly">
				{lettersLayout}
				{submitClosesGrid ? null : submitButton}
			</div>

			<div className="grid grid-cols-3 gap-2 sm:gap-4 w-full font-ui">
				{actionButtons}
			</div>
		</>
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
				className={
					inline
						? "select-none bg-background"
						: "rounded-t-2xl rounded-b-none border-t border-border/60 bg-background shadow-[0_-2px_12px_rgb(0,0,0,0.06)] dark:shadow-[0_-2px_12px_rgb(0,0,0,0.25)] pb-[env(safe-area-inset-bottom)] select-none lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none lg:dark:shadow-none lg:pb-0 lg:select-auto"
				}
			>
				<div className="p-2 lg:px-0 lg:pt-2">
					{isMobileGrid ? (
						<div
							data-slot="mobile-keypad"
							className="mx-auto grid max-w-lg grid-cols-[minmax(0,1fr)_3.5rem] grid-rows-[3.25rem_auto] gap-2 min-[360px]:gap-x-3"
						>
							{guessDisplay}
							{submitButton}
							<div
								className="grid content-center justify-center gap-x-2 gap-y-2.5 min-[360px]:gap-x-3"
								style={{
									gridTemplateColumns: `repeat(${Math.ceil(shuffledLetters.length / 2)}, minmax(0, 4.25rem))`,
								}}
							>
								{shuffledLetters.map(renderLetterButton)}
							</div>
							<div className="grid grid-rows-[repeat(3,minmax(2.875rem,1fr))] gap-2">
								{actionButtons}
							</div>
						</div>
					) : (
						<div className="flex flex-col items-center gap-3 lg:gap-6">
							{guessDisplay}
							{keypad}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
