import { createGuessHash } from "@/lib/puzzle-crypto";
import { applyPuzzleEvent, mergeProgressStates } from "@/lib/puzzle-progress";
import {
	type PuzzleClientEvent,
	type PuzzleProgressState,
	WORDS_PER_BONUS_CLUE,
} from "@/lib/puzzle-types";
import type { QuadratPuzzlePublic } from "@/lib/quadrat-types";

const QUADRAT_STARTING_CLUES = 3;

export function getQuadratClueLimit(bonusWordsFound: number): number {
	return (
		QUADRAT_STARTING_CLUES + Math.floor(bonusWordsFound / WORDS_PER_BONUS_CLUE)
	);
}

export async function getQuadratBonusGuessHashes(
	puzzle: Pick<QuadratPuzzlePublic, "id" | "validNormalizedGuesses">,
): Promise<ReadonlySet<string>> {
	return new Set(
		await Promise.all(
			puzzle.validNormalizedGuesses.map((word) =>
				createGuessHash(puzzle.id, word),
			),
		),
	);
}

export type QuadratEvent = Extract<
	PuzzleClientEvent,
	{ type: "guess_added" | "text_hint_requested" }
>;

export function applyQuadratEvent(
	puzzle: Pick<QuadratPuzzlePublic, "wordSlots">,
	state: PuzzleProgressState,
	event: QuadratEvent,
): PuzzleProgressState {
	if (state.completedAt) return state;
	if (event.type === "guess_added") {
		return applyPuzzleEvent(state, event, puzzle.wordSlots.length);
	}

	const { wordId } = event.payload;
	if (
		state.clueWordIds.length >= getQuadratClueLimit(state.bonusWordsFound) ||
		state.clueWordIds.includes(wordId) ||
		state.guessedWordIds.includes(wordId) ||
		!puzzle.wordSlots.some((slot) => slot.id === wordId)
	) {
		return state;
	}
	const clueWordIds = [...state.clueWordIds, wordId];
	return { ...state, clueWordIds, hintsUsed: clueWordIds.length };
}

export function mergeQuadratProgress(
	existing: PuzzleProgressState | null,
	incoming: PuzzleProgressState,
	bonusGuessHashes: ReadonlySet<string>,
): PuzzleProgressState {
	const merged = mergeProgressStates(existing, incoming);
	const bonusWordsFound = merged.guessHashes.filter((hash) =>
		bonusGuessHashes.has(hash),
	).length;
	// Keep the clues already accepted on this puzzle first.
	const clueWordIds = merged.clueWordIds.slice(
		0,
		getQuadratClueLimit(bonusWordsFound),
	);
	return {
		...merged,
		bonusWordsFound,
		clueWordIds,
		hintsUsed: clueWordIds.length,
		hintedCells: [],
	};
}
