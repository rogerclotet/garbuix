import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
	CompletionWordList,
	useCompletionWords,
} from "@/components/daily/completion-word-list";
import {
	DailyWordsMeter,
	ExtraWordsMeter,
} from "@/components/daily/daily-status";
import { HELD_FOUND_WORD_MS } from "@/components/puzzle/puzzle-animation-timing";
import { PuzzleCompletion } from "@/components/puzzle/puzzle-completion";
import { PuzzleConfetti } from "@/components/puzzle/puzzle-confetti";
import { PuzzleGuessDisplay } from "@/components/puzzle/puzzle-guess-display";
import { PuzzleHintButton } from "@/components/puzzle/puzzle-hint-button";
import { PuzzleProgressPlaceholder } from "@/components/puzzle/puzzle-progress-placeholder";
import { PuzzleTutorialPrompt } from "@/components/puzzle/puzzle-tutorial-prompt";
import { useDailyRollover } from "@/components/puzzle/use-daily-rollover";
import { useIsDesktopLayout } from "@/components/puzzle/use-is-desktop-layout";
import { useSubmitFeedback } from "@/components/puzzle/use-submit-feedback";
import { Button } from "@/components/ui/button";
import { triggerHaptic } from "@/lib/haptics";
import { createPuzzleEvent } from "@/lib/puzzle-client";
import { buildHistoryEntry } from "@/lib/puzzle-helpers";
import {
	calculateHistoryStreaks,
	upsertHistoryEntry,
} from "@/lib/puzzle-streaks";
import { formatGuess } from "@/lib/puzzle-text";
import { WORDS_PER_BONUS_CLUE } from "@/lib/puzzle-types";
import { getRemainingBoard, getWordFromPath } from "@/lib/quadrat-board";
import { resolveQuadratGuess } from "@/lib/quadrat-client";
import {
	hasSeenQuadratTutorial,
	quadratHistoryEntries,
} from "@/lib/quadrat-local";
import { getQuadratClueLimit } from "@/lib/quadrat-progress";
import {
	getQuadratClues,
	getQuadratCompletedHistory,
	getQuadratPageData,
} from "@/lib/quadrat-server-fns";
import { QUADRAT_MIN_WORD_LENGTH } from "@/lib/quadrat-types";
import { useWordClues } from "@/lib/use-word-clues";
import { QUADRAT_CLUE_HIGHLIGHT_MS, QuadratBoard } from "./quadrat-board";
import { QuadratShareDialog } from "./quadrat-share-dialog";
import {
	openQuadratTutorial,
	useQuadratTutorialOpen,
} from "./quadrat-tutorial-store";
import { QuadratWordList } from "./quadrat-word-list";
import { useFlashPath } from "./use-flash-path";
import { useQuadratDecoded } from "./use-quadrat-decoded";
import { useQuadratProgress } from "./use-quadrat-progress";

const CLUE_TOAST_MS = 10_000;
const WORD_LIST_ID = "quadrat-word-list";

export type QuadratPageData = Awaited<ReturnType<typeof getQuadratPageData>>;

export function Quadrat({ initialData }: { initialData: QuadratPageData }) {
	const [data, setData] = useState(initialData);
	const refresh = useCallback(async () => {
		setData(await getQuadratPageData());
	}, []);
	const expired = useDailyRollover(data.rolloverAt, refresh);
	return (
		<QuadratGame
			key={`${data.puzzle.id}:${data.userId}`}
			data={data}
			expired={expired}
		/>
	);
}

function QuadratGame({
	data,
	expired,
}: {
	data: QuadratPageData;
	expired: boolean;
}) {
	const { puzzle, userId } = data;
	const {
		progress,
		ready,
		dispatch,
		loadFailed,
		retryLoad,
		syncFailed,
		syncPending,
	} = useQuadratProgress({ puzzle, initialProgress: data.progress, userId });
	const decoded = useQuadratDecoded({
		puzzle,
		progress,
		enabled: ready,
		initialFrame: data.initialFrame,
	});
	const frame = decoded.frame;
	const retryBoard = loadFailed
		? retryLoad
		: decoded.hasError
			? decoded.retry
			: undefined;
	const visibleProgress = frame?.progress ?? progress;
	const complete = frame !== null && frame.progress.completedAt !== null;
	const [path, setPath] = useState<number[]>([]);
	const { flashPath, flashFoundPath, clearFlashPath } = useFlashPath();
	const [celebrate, setCelebrate] = useState(false);
	const [busy, setBusy] = useState(false);
	const [cluePlayback, setCluePlayback] = useState<{
		wordId: number;
		sequence: number;
	} | null>(null);
	const lastPlayedClueRef = useRef<number | null>(null);
	const boardRef = useRef<HTMLDivElement>(null);
	const wordsRef = useRef<HTMLElement>(null);
	const submitting = useRef(false);
	// Clues the player just asked for, announced once their text arrives.
	const pendingClueToastsRef = useRef(new Set<number>());
	const { submitFeedback, showSubmitFeedback, clearSubmitFeedback } =
		useSubmitFeedback({ newWordDurationMs: HELD_FOUND_WORD_MS });
	const isDesktop = useIsDesktopLayout();
	const tutorialOpen = useQuadratTutorialOpen();

	const board = useMemo(
		() => getRemainingBoard(puzzle, Object.values(frame?.paths ?? {})),
		[puzzle, frame],
	);
	const clueTexts = useWordClues({
		puzzleId: puzzle.id,
		userId,
		wordIds: [
			...visibleProgress.clueWordIds,
			...visibleProgress.guessedWordIds,
		],
		// The server serves an account's clue once it has the request.
		pendingEventCount: syncPending ? 1 : 0,
		initialClues: data.initialClues,
		fetchClues: getQuadratClues,
	});
	const clueCells =
		cluePlayback &&
		!complete &&
		!expired &&
		!visibleProgress.guessedWordIds.includes(cluePlayback.wordId)
			? frame?.clueStarts[cluePlayback.wordId]
			: undefined;
	const clueVisible = clueCells !== undefined;

	useEffect(() => {
		if (!cluePlayback || !clueVisible) return;
		const timer = window.setTimeout(
			() =>
				setCluePlayback((current) =>
					current === cluePlayback ? null : current,
				),
			QUADRAT_CLUE_HIGHLIGHT_MS,
		);
		return () => window.clearTimeout(timer);
	}, [cluePlayback, clueVisible]);

	useEffect(() => {
		for (const wordId of [...pendingClueToastsRef.current]) {
			const clue = clueTexts[wordId];
			if (!clue) continue;
			toast("Pista", { description: clue, duration: CLUE_TOAST_MS });
			pendingClueToastsRef.current.delete(wordId);
		}
	}, [clueTexts]);

	// Keep the board still until the last word's feedback and flash are over.
	const displayComplete =
		complete && submitFeedback === null && flashPath === null;
	const { data: accountHistory } = useQuery({
		queryKey: ["quadrat-completed-history", userId, puzzle.dateKey],
		queryFn: () => getQuadratCompletedHistory(),
		enabled: displayComplete && userId !== null,
		initialData:
			data.initialHistory && userId
				? { userId, entries: data.initialHistory }
				: undefined,
	});
	const currentStreak = useMemo(() => {
		if (!displayComplete) return 0;
		const entries = [
			...(ready ? quadratHistoryEntries(null) : []),
			...(ready && userId ? quadratHistoryEntries(userId) : []),
			...(accountHistory && accountHistory.userId === userId
				? accountHistory.entries
				: []),
		].filter((entry) => entry.completed);
		return calculateHistoryStreaks(
			upsertHistoryEntry(entries, buildHistoryEntry(puzzle, visibleProgress)),
			{ referenceDateKey: puzzle.dateKey },
		).currentStreak;
	}, [accountHistory, displayComplete, puzzle, ready, userId, visibleProgress]);
	const completionWords = useCompletionWords({
		puzzle,
		guessHashes: visibleProgress.guessHashes,
		revealedAnswers: frame?.answers ?? {},
		enabled: displayComplete,
		initialWords: frame?.completionWords,
	});
	const interactive = ready && frame !== null && !busy && !complete && !expired;
	const missingWords = puzzle.wordSlots.filter(
		(slot) => !visibleProgress.guessedWordIds.includes(slot.id),
	);
	const clueCandidates = missingWords.filter(
		(slot) => !visibleProgress.clueWordIds.includes(slot.id),
	);
	const cluesLeft = Math.min(
		clueCandidates.length,
		getQuadratClueLimit(visibleProgress.bonusWordsFound) -
			visibleProgress.clueWordIds.length,
	);
	const replayClues = missingWords.length > 0 && clueCandidates.length === 0;
	const canUseHint = interactive && (cluesLeft > 0 || replayClues);

	const handlePathChange = useCallback(
		(next: number[]) => {
			if (next.length) triggerHaptic();
			clearSubmitFeedback();
			clearFlashPath();
			setPath(next);
		},
		[clearFlashPath, clearSubmitFeedback],
	);

	const handleRelease = useCallback(
		async (released: number[]) => {
			setPath([]);
			// A drag shorter than a word, a tap included, is not a guess.
			if (released.length < QUADRAT_MIN_WORD_LENGTH) return;
			if (!interactive || submitting.current) return;
			const word = getWordFromPath(puzzle.letters, released);
			triggerHaptic("submit");
			submitting.current = true;
			setBusy(true);
			try {
				const result = await resolveQuadratGuess({
					puzzle,
					progress,
					path: released,
				});
				showSubmitFeedback(
					formatGuess(result.displayWord ?? word),
					result.kind,
				);
				const isExtraWord = result.kind === "valid_but_not_in_puzzle";
				const next = dispatch(
					createPuzzleEvent("guess_added", {
						guessHash: result.guessHash,
						matchedWordId: result.matchedSlotId,
						unlockToken: result.unlockToken,
						validNotInPuzzle: isExtraWord,
					}),
				);
				if (
					isExtraWord &&
					next &&
					next.bonusWordsFound % WORDS_PER_BONUS_CLUE === 0
				) {
					triggerHaptic("success");
					toast.success("Pista desbloquejada!", {
						description: `Has trobat ${WORDS_PER_BONUS_CLUE} paraules vàlides de fora del joc.`,
					});
				}
				if (result.kind === "new_word") {
					flashFoundPath(released);
					if (progress.guessedWordIds.length + 1 === puzzle.wordSlots.length) {
						setCelebrate(true);
					}
				}
			} catch (error) {
				console.error("[quadrat] Could not check the guess", error);
				toast.error("No s'ha pogut comprovar la paraula. Torna-ho a provar.");
			} finally {
				submitting.current = false;
				setBusy(false);
			}
		},
		[
			dispatch,
			flashFoundPath,
			interactive,
			progress,
			puzzle,
			showSubmitFeedback,
		],
	);

	const playClue = (wordId: number) => {
		triggerHaptic();
		lastPlayedClueRef.current = wordId;
		setCluePlayback((current) => ({
			wordId,
			sequence: (current?.sequence ?? 0) + 1,
		}));
	};

	const handleHint = () => {
		if (!canUseHint) return;
		if (replayClues) {
			const lastIndex = missingWords.findIndex(
				(slot) => slot.id === lastPlayedClueRef.current,
			);
			const choice = missingWords[(lastIndex + 1) % missingWords.length];
			if (!choice) return;
			const clue = clueTexts[choice.id];
			if (clue) {
				pendingClueToastsRef.current.delete(choice.id);
				toast("Pista", { description: clue, duration: CLUE_TOAST_MS });
			} else {
				pendingClueToastsRef.current.add(choice.id);
			}
			playClue(choice.id);
			return;
		}
		const choice =
			clueCandidates[Math.floor(Math.random() * clueCandidates.length)];
		if (!choice) return;
		if (
			dispatch(createPuzzleEvent("text_hint_requested", { wordId: choice.id }))
		) {
			pendingClueToastsRef.current.add(choice.id);
			playClue(choice.id);
		}
	};

	const boardView = (
		<QuadratBoard
			ariaLabel={frame ? undefined : "Tauler de Garbuix quadrat"}
			letters={puzzle.letters}
			connections={puzzle.connections}
			board={board}
			path={path}
			interactive={interactive}
			complete={frame !== null && displayComplete}
			clueHighlight={
				cluePlayback && clueCells
					? { cells: clueCells, sequence: cluePlayback.sequence }
					: undefined
			}
			flashPath={flashPath}
			onPathChange={handlePathChange}
			onRelease={(released) => void handleRelease(released)}
		/>
	);

	const foundCount = frame?.progress.guessedWordIds.length ?? null;
	const totalWords = puzzle.wordSlots.length;
	const wordList = frame ? (
		<QuadratWordList
			wordSlots={puzzle.wordSlots}
			guessedWordIds={visibleProgress.guessedWordIds}
			answers={frame.answers}
			clueTexts={clueTexts}
			clues={{
				prefixes: new Map(
					Object.entries(frame.clueStarts).map(([id, cells]) => [
						Number(id),
						getWordFromPath(puzzle.letters, cells).toUpperCase(),
					]),
				),
				onReplay: (wordId) => {
					if (!isDesktop) {
						boardRef.current?.focus({ preventScroll: true });
						boardRef.current?.scrollIntoView({ block: "center" });
					}
					playClue(wordId);
				},
			}}
		/>
	) : null;

	const wordsSection = (className: string) => (
		<section
			ref={wordsRef}
			id={WORD_LIST_ID}
			aria-label="Paraules del dia"
			tabIndex={-1}
			className={className}
		>
			<h3 className="mb-3 text-xl font-extrabold tracking-tight">Paraules</h3>
			{wordList}
		</section>
	);

	return (
		<>
			<div
				className={`mx-auto flex h-full max-w-5xl flex-col gap-3 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] lg:grid lg:grid-cols-2 lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-y-6 lg:px-6 lg:py-8 ${displayComplete ? "lg:gap-x-14" : "lg:gap-x-10"}`}
			>
				<PuzzleConfetti fire={celebrate && displayComplete} />
				<div className="shrink-0 lg:col-span-2">
					{displayComplete ? (
						<>
							<PuzzleCompletion
								recap={{
									kind: "stats",
									attempts: visibleProgress.guessCount,
									clues: visibleProgress.hintsUsed,
									streak: currentStreak,
								}}
							/>
							<QuadratShareDialog
								puzzle={puzzle}
								guessCount={visibleProgress.guessCount}
								hintsUsed={visibleProgress.hintsUsed}
							/>
						</>
					) : (
						<div className="relative">
							<div className="overflow-hidden rounded-lg">
								{foundCount === null ? (
									<PuzzleProgressPlaceholder onRetry={retryBoard} />
								) : (
									<>
										<DailyWordsMeter
											foundCount={foundCount}
											totalWords={totalWords}
											guessCount={visibleProgress.guessCount}
										/>
										<ExtraWordsMeter
											bonusCount={visibleProgress.bonusWordsFound}
											reward="una pista"
										/>
									</>
								)}
							</div>
							{frame ? (
								<PuzzleTutorialPrompt
									game="quadrat"
									hasSeenTutorial={hasSeenQuadratTutorial}
									tutorialOpen={tutorialOpen}
									onClick={openQuadratTutorial}
								/>
							) : null}
						</div>
					)}
					{expired ? (
						<p role="status" className="mt-2 text-sm text-muted-foreground">
							Estem preparant el nou Garbuix quadrat...
						</p>
					) : null}
					{syncFailed ? (
						<p role="status" className="mt-2 text-sm text-muted-foreground">
							Progrés desat al navegador. Es sincronitzarà quan torni la
							connexió.
						</p>
					) : null}
					{frame && retryBoard ? (
						<Button variant="outline" onClick={retryBoard} className="mt-2">
							Torna a carregar el tauler
						</Button>
					) : null}
				</div>
				{isDesktop
					? wordsSection(
							"min-h-0 overflow-y-auto lg:col-start-2 lg:row-start-2",
						)
					: null}
				<div className="flex min-h-0 flex-1 flex-col items-center gap-6 lg:col-start-1 lg:row-start-2 lg:[container-type:size]">
					{/* On a phone the panel and the board fill whatever the column leaves
					    above the buttons: the board as wide as the screen allows and no
					    taller than the room under the panel. The side padding keeps a drag
					    that starts near the edge away from the system back gesture. */}
					{/* The desktop height budget reserves room for the guess line, the
					    hint button, and the two gaps above and below the board. */}
					<div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-6 px-4 [container-type:size] lg:max-w-[clamp(12rem,calc(100cqh-9.5rem),24rem)] lg:flex-none lg:gap-10 lg:px-0 lg:[container-type:normal]">
						{displayComplete ? null : (
							<PuzzleGuessDisplay
								currentGuess={getWordFromPath(
									puzzle.letters,
									path,
								).toUpperCase()}
								submitFeedback={submitFeedback}
								quadrat
							/>
						)}
						<div
							ref={boardRef}
							tabIndex={-1}
							className="w-[min(100cqw,calc(100cqh-4.5rem),28rem)] lg:w-full"
						>
							{boardView}
						</div>
					</div>
					{/* A finished day lists every word right under the board, the day's
					    and the extra ones, as the classic game does. */}
					{displayComplete ? (
						<div className="w-full shrink-0">
							<CompletionWordList query={completionWords} />
						</div>
					) : (
						<div className="flex shrink-0 items-center justify-center gap-2">
							<PuzzleHintButton
								canUseHint={canUseHint}
								label={
									frame && replayClues
										? "Repassa pistes"
										: `Pista (${frame ? cluesLeft : "–"})`
								}
								description={
									replayClues
										? "Mantén premut per tornar a veure una pista sense gastar-ne cap"
										: "Mantén premut per rebre la pista d'una paraula i veure on comença al tauler"
								}
								onHint={handleHint}
							/>
							{isDesktop ? null : (
								<Button
									variant="ghost"
									size="lg"
									className="daily-pressable daily-pressable-action h-11 gap-2 touch-manipulation text-primary lg:h-10 lg:hidden"
									disabled={foundCount === null}
									aria-controls={frame ? WORD_LIST_ID : undefined}
									onClick={() => {
										const reduceMotion = window.matchMedia?.(
											"(prefers-reduced-motion: reduce)",
										).matches;
										wordsRef.current?.focus({ preventScroll: true });
										wordsRef.current?.scrollIntoView({
											behavior: reduceMotion ? "instant" : "smooth",
											block: "start",
										});
									}}
								>
									<span className="text-[0.9375rem]/5">Paraules</span>
									<ChevronDown className="size-4" aria-hidden />
								</Button>
							)}
						</div>
					)}
				</div>
			</div>
			{/* The page scrolls to the list on phones while the board keeps its
			    viewport-sized layout. */}
			{frame && !isDesktop
				? wordsSection(
						"mx-auto max-w-5xl px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] lg:hidden",
					)
				: null}
		</>
	);
}
