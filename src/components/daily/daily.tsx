import type { CSSProperties, Ref } from "react";
import { useMemo, useRef, useState } from "react";
import { PuzzleCompletion } from "@/components/puzzle/puzzle-completion";
import { PuzzleConfetti } from "@/components/puzzle/puzzle-confetti";
import {
	KEYPAD_FALLBACK_HEIGHT,
	PuzzleControls,
} from "@/components/puzzle/puzzle-controls";
import { PuzzleFlyingLetters } from "@/components/puzzle/puzzle-flying-letters";
import { PuzzleGrid } from "@/components/puzzle/puzzle-grid";
import { PuzzleProgressPlaceholder } from "@/components/puzzle/puzzle-progress-placeholder";
import { PuzzleRules } from "@/components/puzzle/puzzle-rules";
import { PuzzleTutorialPrompt } from "@/components/puzzle/puzzle-tutorial-prompt";
import { SharePreviewDialog } from "@/components/puzzle/share-preview-dialog";
import { useDecodedProgress } from "@/components/puzzle/use-decoded-progress";
import { useLetterLayout } from "@/components/puzzle/use-letter-layout";
import { usePuzzleAnimations } from "@/components/puzzle/use-puzzle-animations";
import { usePuzzleKeyboard } from "@/components/puzzle/use-puzzle-keyboard";
import { openSignIn } from "@/components/sign-in/sign-in-store";
import { Button } from "@/components/ui/button";
import { WORD_LIST_SECTION_ID } from "@/lib/clue-request-types";
import {
	buildCellLetters,
	buildRevealedCells,
	getFoundPangramSlots,
} from "@/lib/puzzle-helpers";
import { getDeviceId, hasSeenHowToPlay } from "@/lib/puzzle-local";
import { createEmptyProgressState } from "@/lib/puzzle-progress";
import { useActiveSessionUser } from "@/lib/use-active-session-user";
import { CompletionWordList, useCompletionWords } from "./completion-word-list";
import { DailyStatus } from "./daily-status";
import type { DailyData, DailySessionUser } from "./daily-types";
import { DailyWordList } from "./daily-word-list";
import { openHowToPlay } from "./how-to-play-store";
import { useDailyActions } from "./use-daily-actions";
import { useDailyClues } from "./use-daily-clues";
import { useDailyCompletion } from "./use-daily-completion";
import { useDailyOnboarding } from "./use-daily-onboarding";
import { useDailyProgress } from "./use-daily-progress";
import { useDailyShare } from "./use-daily-share";
import { WelcomeDialog } from "./welcome-dialog";
import { WinDialog } from "./win-dialog";
import { WordRulesAnnouncementDialog } from "./word-rules-announcement-dialog";

type DailyProps = {
	initialData: DailyData;
	contentRef?: Ref<HTMLDivElement>;
};

export function Daily(props: DailyProps) {
	return <DailySession key={props.initialData.puzzle.id} {...props} />;
}

function DailySession({ initialData, contentRef }: DailyProps) {
	const { activeUser, sessionConfirmed, session } = useActiveSessionUser(
		initialData.sessionUser,
	);
	const deviceId = useMemo(() => getDeviceId(), []);
	const progressState = useDailyProgress({
		activeUser,
		sessionConfirmed,
		deviceId,
		initialData,
	});
	return (
		<DailyGame
			key={activeUser?.id ?? "anonymous"}
			initialData={initialData}
			contentRef={contentRef}
			activeUser={activeUser}
			progressState={progressState}
			sessionPending={session.isPending}
		/>
	);
}

function DailyGame({
	initialData,
	contentRef,
	activeUser,
	progressState,
	sessionPending,
}: DailyProps & {
	activeUser: DailySessionUser;
	progressState: ReturnType<typeof useDailyProgress>;
	sessionPending: boolean;
}) {
	const puzzle = initialData.puzzle;
	const totalWords = puzzle.wordSlots.length;
	const statsButtonRef = useRef<HTMLButtonElement>(null);
	// A player can opt into any of the three arrangements via /preferencies.
	const effectiveLetterLayout = useLetterLayout();
	// Height of the keypad pinned to the bottom of the classic board. Measured
	// rather than assumed: which arrangement the letters use is a preference, and
	// each one is a different height.
	const [keypadHeight, setKeypadHeight] = useState<number | null>(null);
	const {
		applyLocalEvent,
		derivedProgress: liveProgress,
		pendingEventCount,
		isReady,
	} = progressState;
	const matchesAccount =
		activeUser !== null && activeUser.id === initialData.sessionUser?.id;

	const {
		snapshot: decoded,
		hasError: decodeFailed,
		retry: retryDecode,
	} = useDecodedProgress({
		puzzle,
		progress: liveProgress,
		userId: activeUser?.id ?? null,
		initialFrame: matchesAccount ? initialData.initialFrame : null,
		enabled:
			isReady &&
			(!sessionPending ||
				activeUser !== null ||
				(typeof navigator !== "undefined" && !navigator.onLine)),
	});
	const emptyProgress = useMemo(
		() => createEmptyProgressState(puzzle),
		[puzzle],
	);
	const derivedProgress = decoded?.progress ?? emptyProgress;
	const revealedAnswers = decoded?.answers ?? {};
	const hintLetters = decoded?.hints ?? {};
	const isPresentable = decoded !== null;
	const canPlay = isPresentable && isReady;

	const revealedCells = useMemo(
		() => buildRevealedCells(puzzle, derivedProgress),
		[puzzle, derivedProgress],
	);

	const cellLetters = useMemo(
		() => buildCellLetters(puzzle.wordSlots, revealedAnswers, hintLetters),
		[hintLetters, puzzle.wordSlots, revealedAnswers],
	);

	const pangramWordIds = useMemo(
		() =>
			getFoundPangramSlots(
				puzzle.wordSlots,
				revealedAnswers,
				puzzle.letters,
			).map((slot) => slot.id),
		[puzzle.letters, puzzle.wordSlots, revealedAnswers],
	);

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
	const {
		isComplete,
		displayComplete,
		shouldFireConfetti,
		winDialogOpen,
		setWinDialogOpen,
		streakStats,
		cluesUsed,
		shareStats,
		markCompleting,
	} = useDailyCompletion({ initialData, activeUser, derivedProgress });
	const completionWords = useCompletionWords({
		puzzle,
		guessHashes: derivedProgress.guessHashes,
		revealedAnswers,
		enabled: displayComplete,
		initialWords: decoded?.completionWords,
	});
	const {
		sharePreviewOpen,
		shareTriggerRef,
		setSharePreviewOpen,
		handleShare,
		renderShareCanvas,
	} = useDailyShare({
		puzzle,
		revealedCells,
		stats: shareStats,
		isPresentable,
	});
	const {
		welcomeOpen,
		wordRulesAnnouncementOpen,
		setWordRulesAnnouncementOpen,
		tutorialOpen,
		setWelcomeOpen,
	} = useDailyOnboarding({
		activeUser,
		puzzleDateKey: puzzle.dateKey,
		accountHistoryEntries: initialData.historyEntries,
		isPresentable,
		sharePreviewOpen,
		winDialogOpen,
	});
	const {
		clueGridCells,
		clueGridFading,
		clueTextsByWordId,
		canUseSelfHint,
		canRequestHelp,
		handleHint,
		handleRequestHelp,
		requestedHelpWordIds,
		receivedClues,
		incomingRequests,
		helpGivenRecords,
		respondToClue,
	} = useDailyClues({
		puzzle,
		derivedProgress,
		userId: activeUser?.id ?? null,
		pendingEventCount,
		initialClues: matchesAccount ? initialData.initialClues : undefined,
		revealedCells,
		cellLetters,
		applyLocalEvent,
	});
	const {
		currentGuess,
		triggerHaptic,
		runPressAction,
		runClickAction,
		handleGuess,
		handleLetterClick,
		handleBackspace,
		handleShuffle,
	} = useDailyActions({
		puzzle,
		derivedProgress,
		applyLocalEvent,
		cellLetters,
		revealedCells,
		showSubmitFeedback,
		clearSubmitFeedback,
		triggerFlyingLetters,
		markCompleting,
	});
	usePuzzleKeyboard({
		enabled:
			canPlay && !isComplete && !tutorialOpen && !wordRulesAnnouncementOpen,
		letters: derivedProgress.shuffledLetters,
		guess: currentGuess,
		minimumGuessLength: 4,
		onLetter: handleLetterClick,
		onBackspace: handleBackspace,
		onSubmit: () => {
			void handleGuess();
		},
	});

	const keypadHeightCss = displayComplete
		? "0px"
		: keypadHeight == null
			? KEYPAD_FALLBACK_HEIGHT
			: `${keypadHeight}px`;

	return (
		<>
			<PuzzleConfetti fire={shouldFireConfetti} />
			<PuzzleFlyingLetters {...flyingLettersProps} />
			<div
				ref={isPresentable ? contentRef : undefined}
				// h-full, not min-h-full: the word list below the fold overflows this
				// box on purpose, so the board above it can be sized against the room
				// the viewport really has.
				className="h-full px-3 sm:px-4 lg:flex lg:min-h-0 lg:flex-col lg:px-8 pt-2 sm:pt-3 lg:pt-4 lg:pb-8"
				style={{ "--daily-keypad-h": keypadHeightCss } as CSSProperties}
			>
				<div className="mx-auto h-full w-full max-w-5xl lg:grid lg:h-auto lg:min-h-0 lg:flex-1 lg:grid-cols-[1fr_18rem] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-8 xl:grid-cols-[1fr_20rem]">
					{/* Above the fold: the meters and the board split the room left
					    between the header and the keypad pinned to the bottom, so the
					    board never pushes the word list around and never spills past
					    the keypad. On a desktop this dissolves into the two-column
					    grid, where the keypad sits in the flow of the right column. */}
					<div className="flex h-[calc(100%_-_var(--daily-keypad-h))] flex-col lg:contents">
						<div
							className={`mb-4 shrink-0 sm:mb-6 lg:col-span-2 lg:row-start-1 ${displayComplete ? "pt-2 sm:pt-0" : ""}`}
						>
							{displayComplete ? (
								<PuzzleCompletion
									game="regular"
									dateKey={puzzle.dateKey}
									userId={activeUser?.id ?? null}
									justCompleted={shouldFireConfetti}
									recap={{
										kind: "stats",
										attempts: derivedProgress.guessCount,
										clues: cluesUsed,
										streak: streakStats.currentStreak,
									}}
									actions={
										<Button
											ref={statsButtonRef}
											size="sm"
											variant="ghost"
											aria-haspopup="dialog"
											onClick={() => setWinDialogOpen(true)}
											className="shrink-0 text-primary"
										>
											Veure estadístiques
										</Button>
									}
								/>
							) : (
								<div className="relative">
									{isPresentable ? (
										<>
											<DailyStatus
												progress={derivedProgress}
												totalWords={totalWords}
											/>
											<PuzzleTutorialPrompt
												game="regular"
												hasSeenTutorial={hasSeenHowToPlay}
												tutorialOpen={tutorialOpen}
												onClick={openHowToPlay}
											/>
										</>
									) : (
										<PuzzleProgressPlaceholder
											onRetry={decodeFailed ? retryDecode : undefined}
										/>
									)}
								</div>
							)}
						</div>

						<div
							ref={gridRef}
							className="flex min-h-0 flex-1 flex-col pb-2 lg:col-start-1 lg:row-start-2 lg:pb-8"
						>
							<PuzzleGrid
								fitHeight
								puzzle={puzzle}
								revealedCells={revealedCells}
								cellLetters={cellLetters}
								{...gridEffects}
								clueCells={clueGridCells}
								clueCellsFading={clueGridFading}
							/>
						</div>
						{displayComplete ? (
							<div className="shrink-0 pt-2 pb-2 lg:col-start-1 lg:row-start-3">
								<CompletionWordList
									query={completionWords}
									pangramLetters={puzzle.letters}
								/>
							</div>
						) : null}
					</div>

					<div className="mt-6 flex min-h-0 flex-col gap-6 lg:col-start-2 lg:row-start-2 lg:mt-0 lg:h-full lg:min-h-0">
						{!displayComplete ? (
							<fieldset
								disabled={!canPlay}
								aria-label="Forma una paraula"
								className="min-w-0 shrink-0"
							>
								<PuzzleControls
									aiClueMode
									layout={effectiveLetterLayout}
									canUseHint={canPlay && canUseSelfHint}
									currentGuess={currentGuess}
									hintsUsed={decoded?.progress.hintsUsed ?? null}
									isComplete={displayComplete}
									onHeightChange={setKeypadHeight}
									shuffledLetters={derivedProgress.shuffledLetters}
									onBackspace={handleBackspace}
									onHint={() => {
										triggerHaptic();
										handleHint();
									}}
									onLetterClick={handleLetterClick}
									onShuffle={handleShuffle}
									onSubmitGuess={() => {
										void handleGuess();
									}}
									submitFeedback={submitFeedback}
									runClickAction={runClickAction}
									runPressAction={runPressAction}
								/>
							</fieldset>
						) : null}

						{/* The keypad floats over the bottom of the page, so the last
						    rows need room to clear it. */}
						<div
							id={WORD_LIST_SECTION_ID}
							className={`scroll-mt-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-hidden lg:pb-0 ${
								displayComplete
									? "pb-6"
									: "pb-[calc(var(--daily-keypad-h)_+_1rem)]"
							}`}
						>
							<DailyWordList
								puzzle={puzzle}
								guessedWordIds={derivedProgress.guessedWordIds}
								revealedAnswers={revealedAnswers}
								cellLetters={cellLetters}
								clueTextsByWordId={clueTextsByWordId}
								clueWordIds={derivedProgress.clueWordIds}
								pangramWordIds={pangramWordIds}
								foundClueTextsByWordId={clueTextsByWordId}
								onWordTap={handleLocateWord}
								canRequestHelp={canPlay && canRequestHelp}
								requestedHelpWordIds={requestedHelpWordIds}
								peerCluesByWordId={receivedClues}
								onRequestHelp={(wordId) => {
									triggerHaptic();
									handleRequestHelp(wordId);
								}}
								incomingRequests={incomingRequests}
								helpGivenRecords={helpGivenRecords}
								onRespondToClue={respondToClue}
							/>
							<PuzzleRules game="regular" />
						</div>
					</div>
				</div>
			</div>
			<WelcomeDialog open={welcomeOpen} onOpenChange={setWelcomeOpen} />
			<WordRulesAnnouncementDialog
				open={wordRulesAnnouncementOpen}
				onOpenChange={setWordRulesAnnouncementOpen}
			/>
			<SharePreviewDialog
				open={sharePreviewOpen}
				onOpenChange={setSharePreviewOpen}
				title="Compartir el teu progrés"
				description="La imatge mostra quines caselles has revelat i les lletres del dia, però no les paraules. Així pots presumir del progrés sense fer espòilers a qui encara no ha jugat."
				renderCanvas={renderShareCanvas}
				triggerRef={shareTriggerRef}
				onConfirm={() => {
					setSharePreviewOpen(false);
					void handleShare();
				}}
			/>
			<WinDialog
				open={winDialogOpen}
				triggerRef={statsButtonRef}
				onOpenChange={setWinDialogOpen}
				guessCount={derivedProgress.guessCount}
				hintsUsed={cluesUsed}
				completedAt={derivedProgress.completedAt}
				userId={activeUser?.id ?? null}
				onSignIn={() => {
					setWinDialogOpen(false);
					openSignIn();
				}}
			/>
		</>
	);
}
