import { useEffect } from "react";
import { TriesHistogram } from "@/components/leaderboard/tries-histogram";
import { PuzzleStats } from "@/components/puzzle/puzzle-completion";
import type { PuzzleProgressState } from "@/lib/puzzle-types";
import { useLeaderboard } from "@/lib/use-leaderboard";
import { useLeaderboardViewer } from "@/lib/use-leaderboard-viewer";
import { SaveProgressPrompt } from "./daily-prompts";

const percentageFormat = new Intl.NumberFormat("ca", { style: "percent" });

export function DailyStats({
	showSignIn,
	onSignIn,
	...result
}: Pick<PuzzleProgressState, "guessCount" | "hintsUsed" | "completedAt"> & {
	showSignIn: boolean;
	onSignIn: () => void;
}) {
	// Read here rather than in Daily: the leaderboard stream ticks on every
	// player's progress, and the board above shouldn't re-render for it.
	const { dateKey, entries, localParticipantId, refresh } = useLeaderboard();
	useEffect(() => {
		if (dateKey) refresh();
	}, [dateKey, refresh]);

	const { viewer } = useLeaderboardViewer(dateKey);
	const localIndex = entries.findIndex(
		(entry) =>
			entry.participantId === localParticipantId && entry.completedAt !== null,
	);
	const rankPercentage =
		localIndex >= 0 && entries.length > 1
			? Math.ceil(((localIndex + 1) * 100) / entries.length) / 100
			: null;

	return (
		<>
			<PuzzleStats
				{...result}
				label="Classificació del dia"
				value={
					rankPercentage !== null
						? `Top ${percentageFormat.format(rankPercentage)}`
						: null
				}
			/>
			<TriesHistogram
				entries={entries}
				highlightTries={viewer && !viewer.self ? result.guessCount : null}
				selfParticipantId={localParticipantId}
				animateUpdates
			/>

			{showSignIn && <SaveProgressPrompt onSignIn={onSignIn} />}
		</>
	);
}
