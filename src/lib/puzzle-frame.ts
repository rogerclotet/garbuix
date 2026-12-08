import {
	decodeHintLetters,
	decodeRevealedAnswers,
	type resolveFoundWords,
} from "@/lib/puzzle-client";
import type {
	DailyPuzzlePublic,
	PuzzleProgressState,
} from "@/lib/puzzle-types";

export type PuzzleFrame<Reveals> = Reveals & {
	progress: PuzzleProgressState;
	completionWords?: Awaited<ReturnType<typeof resolveFoundWords>>;
};

export async function decodeCrosswordReveals(
	puzzle: DailyPuzzlePublic,
	progress: PuzzleProgressState,
) {
	const [answers, hints] = await Promise.all([
		decodeRevealedAnswers(puzzle, progress),
		decodeHintLetters(puzzle, progress),
	]);
	return { answers, hints };
}
