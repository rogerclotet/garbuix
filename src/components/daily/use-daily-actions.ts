import { Star } from "lucide-react";
import {
	createElement,
	type SetStateAction,
	useCallback,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import type { usePuzzleAnimations } from "@/components/puzzle/use-puzzle-animations";
import { triggerHaptic } from "@/lib/haptics";

import { createPuzzleEvent, resolveGuess } from "@/lib/puzzle-client";
import {
	getRandomHintCellKey,
	getSlotCellKey,
	isPangram,
} from "@/lib/puzzle-helpers";
import { formatGuess } from "@/lib/puzzle-text";
import {
	type DailyPuzzlePublic,
	type PuzzleClientEvent,
	type PuzzleProgressState,
	WORDS_PER_BONUS_CLUE,
} from "@/lib/puzzle-types";
import { shuffleArray } from "@/lib/shuffle";

const POINTER_CLICK_DEDUP_MS = 350;
// Classic input policy: event recording, bonus words, haptics and feedback.
// Mini uses the same guess resolver but has different input and hint rules.
export function useDailyActions({
	puzzle,
	derivedProgress,
	applyLocalEvent,
	cellLetters,
	revealedCells,
	showSubmitFeedback,
	clearSubmitFeedback,
	triggerFlyingLetters,
	markCompleting,
}: {
	puzzle: DailyPuzzlePublic;
	derivedProgress: PuzzleProgressState;
	applyLocalEvent: (event: PuzzleClientEvent) => void;
	cellLetters: Map<string, string>;
	revealedCells: Set<string>;
	markCompleting: () => void;
} & Pick<
	ReturnType<typeof usePuzzleAnimations>,
	"showSubmitFeedback" | "clearSubmitFeedback" | "triggerFlyingLetters"
>) {
	const totalWords = puzzle.wordSlots.length;
	const [currentGuess, setCurrentGuess] = useState("");
	const lastPointerPressAtRef = useRef(0);
	const runPressAction = useCallback(
		(
			event: React.PointerEvent<HTMLButtonElement>,
			action: () => void,
		): void => {
			if (event.pointerType === "mouse") {
				if (event.type !== "pointerdown" || event.button !== 0) {
					return;
				}
			} else if (event.type !== "pointerup") {
				return;
			}

			lastPointerPressAtRef.current = performance.now();
			event.preventDefault();
			action();
		},
		[],
	);

	const runClickAction = useCallback(
		(_event: React.MouseEvent<HTMLButtonElement>, action: () => void): void => {
			const elapsedSincePointerPress =
				performance.now() - lastPointerPressAtRef.current;
			if (elapsedSincePointerPress < POINTER_CLICK_DEDUP_MS) {
				return;
			}

			action();
		},
		[],
	);

	const handleGuess = useCallback(async () => {
		triggerHaptic("submit");

		if (!currentGuess.trim()) return;
		const guess = currentGuess.trim();
		const prettyGuess = formatGuess(guess);

		if (!/^[a-zA-ZÀ-ÿçÇ·]+$/.test(guess)) {
			showSubmitFeedback(prettyGuess, "invalid_input");
			setCurrentGuess("");
			return;
		}

		const result = await resolveGuess({
			puzzle,
			progress: derivedProgress,
			guess,
		});

		showSubmitFeedback(prettyGuess, result.kind);

		const isNewBonusWord =
			result.kind === "valid_but_not_in_puzzle" && !result.isRepeatGuess;

		const preExistingLetterCells = new Set<string>();
		if (result.kind === "new_word" && result.matchedSlotId != null) {
			const matchedSlot = puzzle.wordSlots.find(
				(wordSlot) => wordSlot.id === result.matchedSlotId,
			);
			if (matchedSlot) {
				for (let index = 0; index < matchedSlot.length; index += 1) {
					const cellKey = getSlotCellKey(matchedSlot, index);
					if (cellLetters.has(cellKey)) {
						preExistingLetterCells.add(cellKey);
					}
				}
			}
		}

		if (!result.isRepeatGuess) {
			applyLocalEvent(
				createPuzzleEvent("guess_added", {
					guessHash: result.guessHash,
					matchedWordId: result.matchedSlotId,
					unlockToken: result.unlockToken,
					validNotInPuzzle: isNewBonusWord,
				}),
			);
		}

		// Every WORDS_PER_BONUS_CLUE-th valid off-puzzle word grants a free random
		// letter reveal. The counter updates asynchronously via the event above, so
		// we look one ahead.
		if (isNewBonusWord) {
			const nextBonusCount = derivedProgress.bonusWordsFound + 1;
			if (nextBonusCount % WORDS_PER_BONUS_CLUE === 0) {
				const cellKey = getRandomHintCellKey(puzzle, revealedCells);
				if (cellKey) {
					applyLocalEvent(
						createPuzzleEvent("bonus_clue_revealed", { cellKey }),
					);
					triggerHaptic("success");
					toast.success("Lletra desbloquejada!", {
						description: `Has trobat ${WORDS_PER_BONUS_CLUE} paraules vàlides de fora del joc.`,
					});
				}
			}
		}

		if (result.kind === "new_word") {
			const isPangramWord =
				result.displayWord != null &&
				isPangram(result.displayWord, puzzle.letters);
			if (result.matchedSlotId != null && result.displayWord) {
				triggerFlyingLetters(
					result.matchedSlotId,
					result.displayWord,
					preExistingLetterCells,
					isPangramWord,
				);
			}

			if (isPangramWord) {
				toast.success("Pangrama!", {
					icon: createElement(Star, {
						"aria-hidden": true,
						className: "size-4 fill-current text-pangram-foreground",
					}),
					description: "Fa servir totes les lletres d'avui.",
				});
			}

			if (derivedProgress.guessedWordIds.length + 1 === totalWords) {
				markCompleting();
			}
		}

		setCurrentGuess("");
	}, [
		applyLocalEvent,
		cellLetters,
		currentGuess,
		derivedProgress,
		puzzle,
		revealedCells,
		showSubmitFeedback,
		totalWords,
		triggerFlyingLetters,
		markCompleting,
	]);

	const updateGuess = useCallback(
		(next: SetStateAction<string>) => {
			triggerHaptic();
			clearSubmitFeedback();
			setCurrentGuess(next);
		},
		[clearSubmitFeedback],
	);
	const handleLetterClick = useCallback(
		(letter: string) => updateGuess((previous) => previous + letter),
		[updateGuess],
	);

	const handleBackspace = useCallback(() => {
		updateGuess((previous) => previous.slice(0, -1));
	}, [updateGuess]);

	const handleShuffle = useCallback(() => {
		triggerHaptic();
		const shuffledLetters = shuffleArray(derivedProgress.shuffledLetters);
		applyLocalEvent(
			createPuzzleEvent("letters_shuffled", {
				shuffledLetters,
			}),
		);
	}, [applyLocalEvent, derivedProgress.shuffledLetters]);

	return {
		currentGuess,
		updateGuess,
		runPressAction,
		runClickAction,
		handleGuess,
		handleLetterClick,
		handleBackspace,
		handleShuffle,
	};
}
