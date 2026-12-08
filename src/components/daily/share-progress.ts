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
export type ShareProgressStats = PuzzleAttemptCounts &
	(
		| { kind: "in-progress"; guessedCount: number }
		| { kind: "complete"; completedAt: string | null; currentStreak: number }
	);

type DailyShareCard = {
	puzzle: DailyPuzzlePublic;
	revealedCells: ReadonlySet<string>;
	stats: ShareProgressStats;
};

function buildStatItems(
	stats: ShareProgressStats,
	totalWords: number,
): PuzzleCardStat[] {
	const items = buildPuzzleAttemptStats(stats);

	if (stats.kind === "in-progress") {
		return [
			{ value: `${stats.guessedCount} / ${totalWords}`, label: "Paraules" },
			...items,
		];
	}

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

export function renderProgressCanvas({
	puzzle,
	revealedCells,
	stats,
}: DailyShareCard): HTMLCanvasElement {
	return renderPuzzleCardCanvas({
		kind: "classic",
		rows: puzzle.rows,
		cols: puzzle.cols,
		gridMask: puzzle.gridMask,
		letters: puzzle.initialShuffledLetters,
		revealedCells,
		dateKey: puzzle.dateKey,
		stats: buildStatItems(stats, puzzle.wordSlots.length),
	});
}

export function shareProgress(card: DailyShareCard) {
	const { puzzle, stats } = card;
	const totalWords = puzzle.wordSlots.length;
	const guessedCount =
		stats.kind === "complete" ? totalWords : stats.guessedCount;
	return shareCanvasImage({
		canvas: renderProgressCanvas(card),
		filename: `garbuix-${puzzle.dateKey}.png`,
		text: `${guessedCount}/${totalWords} https://garbuix.app`,
	});
}
