import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { ModeratedLeaderboard } from "@/components/leaderboard/moderated-leaderboard";
import { TriesHistogram } from "@/components/leaderboard/tries-histogram";
import { pageHead } from "@/components/meta";
import { PuzzleTitle } from "@/components/puzzle-title";
import { getTodayDateKey } from "@/lib/puzzle-dates";
import { useLeaderboard } from "@/lib/use-leaderboard";

export const Route = createFileRoute("/classificacio")({
	head: () =>
		pageHead({
			path: "/classificacio",
			title: "Classificació del dia · Garbuix!",
			description:
				"Consulta la classificació dels mots encreuats d’avui i els intents dels jugadors de Garbuix.",
		}),
	loader: () => ({ dateKey: getTodayDateKey() }),
	component: LeaderboardPage,
});

function LeaderboardPending() {
	return (
		<div className="mx-auto flex max-w-2xl flex-col items-center gap-3 px-4 py-16 text-muted-foreground">
			<Loader2 className="size-6 animate-spin" />
			<p className="text-sm">Carregant la classificació…</p>
		</div>
	);
}

function LeaderboardPage() {
	const initial = Route.useLoaderData();
	const live = useLeaderboard();
	const dateKey = live.dateKey ?? initial.dateKey;

	// Force the (long-lived, root-level) stream to reconnect when the page opens
	// so a stale connection can't keep showing old values until a manual refresh.
	const { refresh } = live;
	useEffect(() => {
		refresh();
	}, [refresh]);

	const { entries } = live;
	const loading =
		(live.status === "idle" || live.status === "connecting") &&
		entries.length === 0;

	// Only mark the reader's own bucket once they've finished today's puzzle.
	const localEntry = entries.find(
		(entry) => entry.participantId === live.localParticipantId,
	);
	const localTries =
		localEntry?.completedAt != null ? localEntry.tryCount : null;

	return (
		<div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-6 sm:py-10">
			<header>
				<PuzzleTitle dateKey={dateKey} />
			</header>
			{loading ? (
				<LeaderboardPending />
			) : (
				<TriesHistogram
					entries={entries}
					highlightTries={localTries}
					selfParticipantId={live.localParticipantId}
				/>
			)}
			<ModeratedLeaderboard
				dateKey={dateKey}
				entries={entries}
				emptyMessage="Encara no hi ha cap jugador. Sigues el primer!"
				showBans
				showNameHistory
				showStandings={
					!loading && (live.status === "open" || entries.length > 0)
				}
			/>
			{live.status === "error" && entries.length === 0 ? (
				<p role="status" className="text-center text-sm text-muted-foreground">
					No s’ha pogut carregar la classificació.
				</p>
			) : null}
		</div>
	);
}
