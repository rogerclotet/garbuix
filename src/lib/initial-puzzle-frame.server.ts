import { captureException } from "@sentry/tanstackstart-react";
import { resolveFoundWords } from "@/lib/puzzle-client";
import type { PuzzleFrame } from "@/lib/puzzle-frame";
import { createEmptyProgressState } from "@/lib/puzzle-progress";
import type {
	DailyPuzzlePublic,
	PuzzleProgressState,
} from "@/lib/puzzle-types";

type FramePuzzle = Pick<DailyPuzzlePublic, "id" | "validNormalizedGuesses"> & {
	wordSlots: readonly unknown[];
	initialShuffledLetters?: string[];
};

// Render only the reveals unlocked by this session's saved progress. The client
// can still recover local progress or retry decoding if a saved frame fails.
export async function getInitialPuzzleFrame<
	Puzzle extends FramePuzzle,
	Reveals extends { answers: Record<number, string> },
>({
	puzzle,
	userId,
	progress,
	decode,
}: {
	puzzle: Puzzle;
	userId: string | null;
	progress: PuzzleProgressState | null;
	decode: (puzzle: Puzzle, progress: PuzzleProgressState) => Promise<Reveals>;
}): Promise<PuzzleFrame<Reveals> | null> {
	if (userId === null) return null;
	const saved =
		progress ??
		createEmptyProgressState({
			id: puzzle.id,
			initialShuffledLetters: puzzle.initialShuffledLetters ?? [],
		});
	try {
		const reveals = await decode(puzzle, saved);
		const completionWords =
			saved.completedAt ||
			saved.guessedWordIds.length === puzzle.wordSlots.length
				? await resolveFoundWords({
						puzzle,
						guessHashes: saved.guessHashes,
						revealedAnswers: reveals.answers,
					})
				: undefined;
		return { ...reveals, progress: saved, completionWords };
	} catch (error) {
		captureException(error);
		return null;
	}
}
