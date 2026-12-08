import {
	buildPuzzleAttemptStats,
	type PuzzleAttemptCounts,
	type PuzzleCardStat,
	renderPuzzleCardCanvas,
} from "@/lib/puzzle-card";
import { formatMadridTime } from "@/lib/puzzle-dates";
import type { DailyPuzzlePublic } from "@/lib/puzzle-types";
import { shareCanvasImage } from "@/lib/share-image";

const STREAK_THRESHOLD = 3;
export type ShareCompletionStats = PuzzleAttemptCounts & {
	completedAt: string | null;
	currentStreak: number;
};

function buildStatItems(stats: ShareCompletionStats): PuzzleCardStat[] {
	const items = buildPuzzleAttemptStats(stats);

	if (stats.completedAt) {
		const completedDate = new Date(stats.completedAt);
		if (!Number.isNaN(completedDate.getTime())) {
			items.push({
				value: formatMadridTime(completedDate),
				label: "Acabat",
			});
		}
	}

	if (stats.currentStreak >= STREAK_THRESHOLD) {
		items.push({
			value: `${stats.currentStreak} 🔥`,
			label: stats.currentStreak === 1 ? "Ratxa (dia)" : "Ratxa (dies)",
		});
	}

	return items;
}

export function renderProgressCanvas(
	puzzle: DailyPuzzlePublic,
	revealedCells: Set<string>,
	guessedCount: number,
	totalWords: number,
	completionStats?: ShareCompletionStats,
): HTMLCanvasElement {
	return renderPuzzleCardCanvas({
		kind: "classic",
		rows: puzzle.rows,
		cols: puzzle.cols,
		gridMask: puzzle.gridMask,
		letters: puzzle.initialShuffledLetters,
		revealedCells,
		dateKey: puzzle.dateKey,
		detail: `${guessedCount} / ${totalWords} paraules`,
		stats: completionStats ? buildStatItems(completionStats) : [],
	});
}

export function shareProgress(
	puzzle: DailyPuzzlePublic,
	revealedCells: Set<string>,
	guessedCount: number,
	totalWords: number,
	completionStats?: ShareCompletionStats,
) {
	return shareCanvasImage({
		canvas: renderProgressCanvas(
			puzzle,
			revealedCells,
			guessedCount,
			totalWords,
			completionStats,
		),
		filename: `garbuix-${puzzle.dateKey}.png`,
		text: `${guessedCount}/${totalWords} https://garbuix.app`,
	});
}
