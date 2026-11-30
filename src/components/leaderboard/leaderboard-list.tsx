import { Fragment, type ReactNode, useId, useState } from "react";
import { LeaderboardRow } from "@/components/leaderboard/leaderboard-row";
import { Button } from "@/components/ui/button";
import type {
	HiddenLeaderboardEntry,
	LeaderboardEntry,
} from "@/lib/leaderboard-types";

type LeaderboardListProps = {
	entries: LeaderboardEntry[];
	localParticipantId?: string | null;
	emptyMessage?: string;
	selfHidden?: HiddenLeaderboardEntry;
	renderAvatar?: (entry: LeaderboardEntry, avatar: ReactNode) => ReactNode;
};

const TOP_COUNT = 10;
const NEIGHBOR_COUNT = 2;

export function LeaderboardList({
	entries,
	localParticipantId = null,
	emptyMessage = "Encara no hi ha jugadors al rànquing.",
	selfHidden,
	renderAvatar,
}: LeaderboardListProps) {
	const [expanded, setExpanded] = useState(false);
	const listId = useId();

	if (entries.length === 0 && !selfHidden) {
		return (
			<p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-muted-foreground text-sm">
				{emptyMessage}
			</p>
		);
	}

	const ranked = entries.map((entry, index) => ({ rank: index + 1, entry }));
	const localRank = ranked.find(
		({ entry }) => entry.participantId === localParticipantId,
	)?.rank;
	const compactRows = ranked.filter(
		({ rank }) =>
			rank <= TOP_COUNT ||
			(localRank != null && Math.abs(rank - localRank) <= NEIGHBOR_COUNT),
	);
	const rows = expanded ? ranked : compactRows;

	return (
		<div className="flex flex-col gap-3">
			<ol id={listId} className="flex flex-col gap-1">
				{rows.map(({ rank, entry }, index) => {
					const skipped = rank - (rows[index - 1]?.rank ?? 0) - 1;
					return (
						<Fragment key={entry.participantId}>
							{skipped > 0 ? (
								<li
									role="presentation"
									className="flex items-center gap-3 px-3 py-1 text-muted-foreground text-xs before:flex-1 before:border-t before:border-dashed before:border-border after:flex-1 after:border-t after:border-dashed after:border-border"
								>
									{skipped === 1
										? "1 resultat omès"
										: `${skipped} resultats omesos`}
								</li>
							) : null}
							<LeaderboardRow
								rank={rank}
								entry={entry}
								highlighted={rank === localRank}
								renderAvatar={
									renderAvatar
										? (avatar) => renderAvatar(entry, avatar)
										: undefined
								}
							/>
						</Fragment>
					);
				})}
			</ol>
			{compactRows.length < ranked.length ? (
				<div className="flex justify-center">
					<Button
						type="button"
						variant="ghost"
						className="rounded-none text-muted-foreground"
						aria-controls={listId}
						aria-expanded={expanded}
						onClick={() => setExpanded((current) => !current)}
					>
						{expanded ? "Mostra menys resultats" : "Mostra tots els resultats"}
					</Button>
				</div>
			) : null}
			{selfHidden ? (
				<ul aria-label="El teu resultat">
					<LeaderboardRow
						entry={selfHidden.entry}
						hiddenReason={selfHidden.reason}
						highlighted
					/>
				</ul>
			) : null}
		</div>
	);
}
