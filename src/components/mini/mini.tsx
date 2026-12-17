import { Star } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { CompletedPuzzleWordList } from "@/components/daily/completion-word-list";
import { useMiniProgress } from "@/components/mini/use-mini-progress";
import { PuzzleCompletion } from "@/components/puzzle/puzzle-completion";
import { PuzzleConfetti } from "@/components/puzzle/puzzle-confetti";
import { PuzzleControls } from "@/components/puzzle/puzzle-controls";
import { PuzzleFlyingLetters } from "@/components/puzzle/puzzle-flying-letters";
import { PuzzleGrid } from "@/components/puzzle/puzzle-grid";
import { PuzzleProgressPlaceholder } from "@/components/puzzle/puzzle-progress-placeholder";
import { SimpleWordList } from "@/components/puzzle/simple-word-list";
import { useDailyRollover } from "@/components/puzzle/use-daily-rollover";
import { useDecodedProgress } from "@/components/puzzle/use-decoded-progress";
import { useLetterLayout } from "@/components/puzzle/use-letter-layout";
import { usePuzzleAnimations } from "@/components/puzzle/use-puzzle-animations";
import { usePuzzleKeyboard } from "@/components/puzzle/use-puzzle-keyboard";
import { useRevealedWords } from "@/components/puzzle/use-revealed-words";
import { Button } from "@/components/ui/button";
import { triggerHaptic } from "@/lib/haptics";
import {
	isMiniWordLength,
	MINI_MAX_WORD_LENGTH,
	MINI_MIN_WORD_LENGTH,
} from "@/lib/mini-rules";
import { getMiniPageData } from "@/lib/mini-server-fns";
import { createPuzzleEvent, resolveGuess } from "@/lib/puzzle-client";
import {
	buildCellLetters,
	buildRevealedCells,
	getRandomHintCellKey,
} from "@/lib/puzzle-helpers";
import { formatGuess } from "@/lib/puzzle-text";
import { shuffleArray } from "@/lib/shuffle";

export type MiniPageData = Awaited<ReturnType<typeof getMiniPageData>>;

export function Mini({ initialData }: { initialData: MiniPageData }) {
	const [data, setData] = useState(initialData);
	const refresh = useCallback(async () => {
		setData(await getMiniPageData());
	}, []);
	const expired = useDailyRollover(data.rolloverAt, refresh);
	return (
		<MiniGame
			key={`${data.puzzle.id}:${data.userId}`}
			data={data}
			expired={expired}
		/>
	);
}

function MiniGame({ data, expired }: { data: MiniPageData; expired: boolean }) {
	const { puzzle, userId } = data;
	const letterLayout = useLetterLayout();
	const { progress, ready, dispatch, syncFailed } = useMiniProgress({
		puzzle,
		initialProgress: data.progress,
		userId,
	});
	const decoded = useDecodedProgress({
		puzzle,
		progress,
		userId,
		enabled: ready,
		initialFrame: data.initialFrame,
	});
	const [guess, setGuess] = useState("");
	const {
		gridRef,
		gridEffects,
		flyingLettersProps,
		submitFeedback,
		showSubmitFeedback,
		clearSubmitFeedback,
		triggerFlyingLetters,
		handleLocateWord,
	} = usePuzzleAnimations(puzzle);
	const [celebrate, setCelebrate] = useState(false);
	const [busy, setBusy] = useState(false);
	const submitting = useRef(false);
	const snapshot = decoded.snapshot;
	const isPresentable = snapshot !== null;
	const canPlay = ready && isPresentable;
	const visibleProgress = snapshot?.progress;
	const complete = snapshot !== null && snapshot.progress.completedAt !== null;
	// Keep the board still and the feedback visible until the last word lands.
	const displayComplete =
		complete && submitFeedback === null && gridEffects.animatingWordId === null;
	const cellLetters = buildCellLetters(
		puzzle.wordSlots,
		snapshot?.answers ?? {},
		snapshot?.hints ?? {},
	);
	const revealedCells = buildRevealedCells(puzzle, progress);
	const canUseHint =
		canPlay &&
		!complete &&
		puzzle.hintCapsules.some(({ cellKey }) => !revealedCells.has(cellKey));

	useRevealedWords({
		puzzle,
		snapshot,
		enabled: canPlay && !expired && !complete,
		onFound: (guesses) => {
			for (const guess of guesses) dispatch(guess);
			if (
				progress.guessedWordIds.length + guesses.length ===
				puzzle.wordSlots.length
			)
				setCelebrate(true);
		},
	});

	const appendLetter = useCallback(
		(letter: string) => {
			triggerHaptic();
			clearSubmitFeedback();
			setGuess((current) =>
				current.length < MINI_MAX_WORD_LENGTH
					? current + letter.toUpperCase()
					: current,
			);
		},
		[clearSubmitFeedback],
	);
	const backspace = useCallback(() => {
		triggerHaptic();
		clearSubmitFeedback();
		setGuess((current) => current.slice(0, -1));
	}, [clearSubmitFeedback]);
	const submit = useCallback(async () => {
		if (
			!canPlay ||
			expired ||
			progress.completedAt ||
			!isMiniWordLength(guess.length) ||
			submitting.current
		)
			return;
		triggerHaptic("submit");
		submitting.current = true;
		setBusy(true);
		try {
			const result = await resolveGuess({ puzzle, progress, guess });
			showSubmitFeedback(formatGuess(guess), result.kind);
			dispatch(
				createPuzzleEvent("guess_added", {
					guessHash: result.guessHash,
					matchedWordId: result.matchedSlotId,
					unlockToken: result.unlockToken,
					validNotInPuzzle: result.kind === "valid_but_not_in_puzzle",
				}),
			);
			setGuess("");
			if (result.kind === "new_word") {
				if (result.matchedSlotId !== null && result.displayWord) {
					triggerFlyingLetters(
						result.matchedSlotId,
						result.displayWord,
						new Set(cellLetters.keys()),
					);
				}
				if (progress.guessedWordIds.length + 1 === puzzle.wordSlots.length) {
					setCelebrate(true);
				}
			}
		} catch {
			toast.error("No s'ha pogut comprovar la paraula. Torna-ho a provar.");
		} finally {
			submitting.current = false;
			setBusy(false);
		}
	}, [
		cellLetters,
		dispatch,
		expired,
		guess,
		canPlay,
		progress,
		puzzle,
		showSubmitFeedback,
		triggerFlyingLetters,
	]);

	const guessInput = usePuzzleKeyboard({
		enabled: canPlay && !expired && !complete,
		letters: puzzle.letters,
		guess,
		minimumGuessLength: MINI_MIN_WORD_LENGTH,
		maximumGuessLength: MINI_MAX_WORD_LENGTH,
		isBusy: () => submitting.current,
		onGuessChange: (next) => {
			triggerHaptic();
			clearSubmitFeedback();
			setGuess(next.toUpperCase());
		},
		onLetter: appendLetter,
		onBackspace: backspace,
		onSubmit: () => {
			void submit();
		},
	});

	const hint = () => {
		if (!canUseHint || expired || busy) return;
		const cellKey = getRandomHintCellKey(puzzle, revealedCells);
		if (!cellKey) return;
		triggerHaptic();
		dispatch(createPuzzleEvent("hint_used", { cellKey }));
	};

	const shuffle = () => {
		if (!canPlay || complete || expired || busy) return;
		triggerHaptic();
		dispatch(
			createPuzzleEvent("letters_shuffled", {
				shuffledLetters: shuffleArray(progress.shuffledLetters),
			}),
		);
	};

	const foundCount = visibleProgress?.guessedWordIds.length ?? 0;
	const wordProgress = (
		<div
			className={`flex shrink-0 gap-1 ${displayComplete ? "justify-start" : "justify-center"}`}
			role="img"
			aria-label={
				displayComplete
					? "Cinc estrelles"
					: `${foundCount} de 5 paraules trobades`
			}
		>
			{puzzle.wordSlots.map((slot, index) => (
				<Star
					key={slot.id}
					aria-hidden
					className={`size-5 sm:size-6 ${index < foundCount ? "fill-[var(--mini-gold)] text-[var(--mini-gold)]" : "text-border"}`}
				/>
			))}
		</div>
	);

	return (
		<div className="mini-game mx-auto flex h-full max-w-4xl flex-col gap-2 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] lg:gap-4 lg:px-6 lg:pt-8 lg:pb-[calc(env(safe-area-inset-bottom)+2rem)]">
			<PuzzleConfetti fire={celebrate && displayComplete} />
			<PuzzleFlyingLetters {...flyingLettersProps} />
			{displayComplete ? (
				<PuzzleCompletion recap={{ kind: "stars", stars: wordProgress }} />
			) : isPresentable ? (
				wordProgress
			) : (
				<PuzzleProgressPlaceholder
					compact
					onRetry={decoded.hasError ? decoded.retry : undefined}
				/>
			)}
			{expired ? (
				<p role="status">Estem preparant el nou Garbuixmini...</p>
			) : null}
			{syncFailed ? (
				<p role="status" className="mb-2 text-sm text-muted-foreground">
					Progrés desat al navegador. Es sincronitzarà quan torni la connexió.
				</p>
			) : null}
			{isPresentable && decoded.hasError ? (
				<Button variant="outline" onClick={decoded.retry}>
					Torna a carregar les lletres
				</Button>
			) : null}
			<div
				className={`flex min-h-0 flex-1 flex-col gap-2 ${displayComplete ? "" : "lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-8"}`}
			>
				<div className="flex min-h-0 w-full flex-1 flex-col gap-2 lg:h-full">
					<div
						ref={gridRef}
						className="mx-auto flex min-h-0 w-full max-w-xs flex-1 [--max-cell-size:2.5rem] lg:[--max-cell-size:3.5rem] lg:max-w-sm"
					>
						<PuzzleGrid
							fitHeight
							puzzle={puzzle}
							revealedCells={new Set(cellLetters.keys())}
							cellLetters={cellLetters}
							{...gridEffects}
						/>
					</div>
					{/* Above the input panel so it stays visible on short phones. */}
					{displayComplete ? null : (
						<SimpleWordList
							wordSlots={puzzle.wordSlots}
							guessedWordIds={visibleProgress?.guessedWordIds ?? []}
							cellLetters={cellLetters}
							onWordTap={handleLocateWord}
						/>
					)}
				</div>
				{!displayComplete ? (
					<div className="-mx-4 w-[calc(100%+2rem)] shrink-0 touch-none space-y-1 rounded-t-2xl border-t border-border/60 bg-background px-4 pt-2 lg:mx-0 lg:w-full lg:max-w-sm lg:touch-auto lg:space-y-3 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0">
						<fieldset
							disabled={!canPlay || busy || expired || complete}
							aria-label="Forma una paraula"
						>
							<PuzzleControls
								mini
								canSubmit={isMiniWordLength(guess.length)}
								inline
								aiClueMode={false}
								layout={letterLayout}
								canUseHint={canUseHint}
								currentGuess={guess}
								guessInput={guessInput}
								hintsUsed={visibleProgress?.hintsUsed ?? 0}
								isComplete={displayComplete}
								shuffledLetters={
									isPresentable
										? progress.shuffledLetters
										: puzzle.initialShuffledLetters
								}
								onBackspace={backspace}
								onHint={hint}
								onLetterClick={appendLetter}
								onShuffle={shuffle}
								onSubmitGuess={() => void submit()}
								submitFeedback={submitFeedback}
								runClickAction={(event, action) => {
									action();
									if (event.detail > 0) event.currentTarget.blur();
								}}
								runPressAction={() => {}}
							/>
						</fieldset>
					</div>
				) : null}
			</div>
			{displayComplete ? (
				<CompletedPuzzleWordList
					puzzle={puzzle}
					guessHashes={snapshot.progress.guessHashes}
					revealedAnswers={snapshot.answers}
					initialWords={snapshot.completionWords}
					displayWords={puzzle.displayWords}
				/>
			) : null}
		</div>
	);
}
