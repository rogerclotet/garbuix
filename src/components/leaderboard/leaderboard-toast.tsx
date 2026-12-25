import { PartyPopper } from "lucide-react";
import { Fragment, useEffect } from "react";
import { toast } from "sonner";
import { useLeaderboard } from "@/lib/use-leaderboard";
import { isPageActive, whilePageActive } from "@/lib/while-page-active";

const COALESCE_WINDOW_MS = 5_000;
const MAX_NAMED_PLAYERS = 3;

type PlayerActivity = {
	participantId: string;
	name: string;
	wordsAdded: number;
	wordsFound: number;
	totalWords: number;
	completed: boolean;
};

function progressMessage({
	wordsAdded,
	wordsFound,
	totalWords,
}: PlayerActivity) {
	const progress = totalWords > 0 ? ` (${wordsFound}/${totalWords})` : "";
	if (wordsFound === 1) return `ha trobat la primera paraula${progress}`;
	if (wordsAdded === 1) return `ha trobat una paraula més${progress}`;
	return `ha trobat ${wordsAdded} paraules més${progress}`;
}

function Completions({ players }: { players: PlayerActivity[] }) {
	return (
		<div className="flex items-start gap-1.5">
			<PartyPopper
				aria-hidden="true"
				className="mt-0.5 size-4 shrink-0 text-primary"
			/>
			<span>
				{players.length > MAX_NAMED_PLAYERS
					? `${players.length} jugadors`
					: players.map((player, index) => (
							<Fragment key={player.participantId}>
								{index > 0 && (index === players.length - 1 ? " i " : ", ")}
								<strong>{player.name}</strong>
							</Fragment>
						))}
				{players.length === 1 ? " ha" : " han"} trobat totes les paraules!
			</span>
		</div>
	);
}

function ActivitySummary({ players }: { players: PlayerActivity[] }) {
	const completed = players.filter((player) => player.completed);
	const ongoing = players.filter((player) => !player.completed);
	return (
		<div className="grid gap-1 wrap-anywhere">
			{completed.length > 0 && <Completions players={completed} />}
			{players.length > MAX_NAMED_PLAYERS && ongoing.length > 0 ? (
				<div>
					{ongoing.length === 1
						? `Un altre jugador ${progressMessage(ongoing[0])}`
						: `${ongoing.length} jugadors${completed.length > 0 ? " més" : ""} han trobat paraules.`}
				</div>
			) : (
				ongoing.map((player) => (
					<div key={player.participantId}>
						<strong>{player.name}</strong> {progressMessage(player)}
					</div>
				))
			)}
		</div>
	);
}

export function LeaderboardToasts() {
	const { subscribe, localParticipantId } = useLeaderboard();

	useEffect(
		() =>
			whilePageActive(() => {
				const displayed = new Set<string | number>();
				const pending = new Map<string, PlayerActivity>();
				let timer: number | undefined;
				const clearPending = () => {
					window.clearTimeout(timer);
					timer = undefined;
					pending.clear();
				};
				const flush = () => {
					const players = Array.from(pending.values());
					clearPending();
					if (isPageActive()) {
						const id = toast(<ActivitySummary players={players} />, {
							duration: 6_000,
							onDismiss: () => displayed.delete(id),
							onAutoClose: () => displayed.delete(id),
						});
						displayed.add(id);
					}
				};

				const unsubscribe = subscribe((event) => {
					if (event.type === "refresh") {
						clearPending();
						return;
					}
					const { entry, delta } = event;
					if (
						entry.participantId === localParticipantId ||
						!isPageActive() ||
						(!delta.justCompleted && delta.wordsAdded <= 0)
					)
						return;

					const previous = pending.get(entry.participantId);
					pending.set(entry.participantId, {
						participantId: entry.participantId,
						name: entry.name,
						wordsAdded: (previous?.wordsAdded ?? 0) + delta.wordsAdded,
						wordsFound: entry.wordsFound,
						totalWords: entry.totalWords,
						completed:
							delta.justCompleted ||
							entry.completedAt !== null ||
							previous?.completed === true,
					});
					timer ??= window.setTimeout(flush, COALESCE_WINDOW_MS);
				});

				return () => {
					for (const id of displayed) toast.dismiss(id);
					unsubscribe();
					clearPending();
				};
			}),
		[subscribe, localParticipantId],
	);

	return null;
}
