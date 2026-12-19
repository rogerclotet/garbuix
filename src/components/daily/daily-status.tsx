import { useLayoutEffect, useRef } from "react";
import {
	type PuzzleProgressState,
	WORDS_PER_BONUS_CLUE,
} from "@/lib/puzzle-types";
import { animateExtraWord } from "./animate-extra-word";

export function DailyStatus({
	progress,
	totalWords,
}: {
	progress: PuzzleProgressState;
	totalWords: number;
}) {
	return (
		<div className="flex flex-col overflow-hidden rounded-lg">
			<DailyWordsMeter
				foundCount={progress.guessedWordIds.length}
				totalWords={totalWords}
				guessCount={progress.guessCount}
			/>
			<ExtraWordsMeter
				bonusCount={progress.bonusWordsFound}
				reward="una lletra"
			/>
		</div>
	);
}

export function ExtraWordsMeter({
	bonusCount,
	reward,
}: {
	bonusCount: number;
	reward: "una lletra" | "una pista";
}) {
	const fillRef = useRef<HTMLDivElement>(null);
	const previousCount = useRef(bonusCount);
	useLayoutEffect(() => {
		const previous = previousCount.current;
		previousCount.current = bonusCount;
		if (fillRef.current && bonusCount === previous + 1) {
			return animateExtraWord(fillRef.current, bonusCount);
		}
	}, [bonusCount]);
	const bonusInCycle = bonusCount % WORDS_PER_BONUS_CLUE;
	const bonusPercent = (bonusInCycle / WORDS_PER_BONUS_CLUE) * 100;
	const wordsToNextClue = WORDS_PER_BONUS_CLUE - bonusInCycle;
	return (
		<div
			className="relative h-6 overflow-hidden bg-blue-500/10 dark:bg-blue-400/10"
			role="progressbar"
			aria-valuenow={bonusInCycle}
			aria-valuemin={0}
			aria-valuemax={WORDS_PER_BONUS_CLUE}
			aria-label="Paraules vàlides de fora del joc"
		>
			<div
				ref={fillRef}
				className="absolute inset-y-0 left-0 bg-blue-500/25"
				style={{ width: `${bonusPercent}%` }}
			/>
			<div className="relative flex h-full items-center justify-between gap-2 px-2.5 text-xs font-semibold font-ui">
				<span className="flex items-baseline gap-1">
					<span className="tabular-nums text-xs text-blue-900 dark:text-blue-100">
						{bonusCount}
					</span>
					<span className="ml-1 text-blue-900 dark:text-blue-100">
						{bonusCount === 1 ? "paraula extra" : "paraules extra"}
					</span>
				</span>
				<span className="tabular-nums text-blue-900 dark:text-blue-100">
					{wordsToNextClue} per a {reward}
				</span>
			</div>
		</div>
	);
}

export function DailyWordsMeter({
	foundCount,
	totalWords,
	guessCount,
}: {
	foundCount: number;
	totalWords: number;
	guessCount: number;
}) {
	const percent = Math.min(100, Math.max(0, (foundCount / totalWords) * 100));
	return (
		<div
			className="relative h-9 overflow-hidden bg-muted/40"
			role="progressbar"
			aria-valuenow={foundCount}
			aria-valuemin={0}
			aria-valuemax={totalWords}
			aria-label="Paraules trobades"
		>
			<div
				className="absolute inset-y-0 left-0 bg-primary/15 transition-[width] duration-500 ease-out"
				style={{ width: `${percent}%` }}
			/>
			<div className="relative flex h-full items-center justify-between gap-2 px-2.5 text-xs font-semibold font-ui">
				<span className="flex items-baseline gap-1">
					<span className="text-foreground tabular-nums text-xs">
						{foundCount}
					</span>
					<span className="text-muted-foreground">/</span>
					<span className="text-muted-foreground tabular-nums">
						{totalWords}
					</span>
					<span className="ml-1 text-muted-foreground">
						{totalWords === 1 ? "paraula" : "paraules"}
					</span>
				</span>
				<span className="text-muted-foreground tabular-nums">
					{guessCount} {guessCount === 1 ? "intent" : "intents"}
				</span>
			</div>
		</div>
	);
}
