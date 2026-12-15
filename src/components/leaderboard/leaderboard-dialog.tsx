import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Loader2, Trophy, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { ModeratedLeaderboard } from "@/components/leaderboard/moderated-leaderboard";
import { TriesHistogram } from "@/components/leaderboard/tries-histogram";
import { PuzzleTitle } from "@/components/puzzle-title";
import { Button } from "@/components/ui/button";
import { getTodayDateKey } from "@/lib/puzzle-dates";
import { useLeaderboard } from "@/lib/use-leaderboard";

function LeaderboardPending() {
	return (
		<div className="mx-auto flex max-w-2xl flex-col items-center gap-3 px-4 py-16 text-muted-foreground">
			<Loader2 className="size-6 animate-spin" />
			<p className="text-sm">Carregant la classificació…</p>
		</div>
	);
}

export function LeaderboardDialog() {
	const linked = useRouterState({
		select: (state) => state.location.hash === "classificacio",
	});
	const navigate = useNavigate();
	const [open, setOpen] = useState(false);

	return (
		<Dialog.Root
			open={open || linked}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next && linked)
					void navigate({
						to: "/",
						replace: true,
						resetScroll: false,
						search: true,
						hash: "",
					});
			}}
		>
			<Dialog.Trigger asChild>
				<Button
					variant="ghost"
					size="icon"
					className="size-11 rounded-full sm:size-9"
					aria-label="Classificació"
				>
					<Trophy className="size-5" />
				</Button>
			</Dialog.Trigger>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 z-50 bg-black/20 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 duration-150" />
				<Dialog.Content
					aria-describedby={undefined}
					className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] flex-col rounded-t-2xl bg-background pb-[env(safe-area-inset-bottom)] shadow-lg ring-1 ring-foreground/10 outline-none duration-150 motion-safe:data-open:animate-in motion-safe:data-closed:animate-out max-sm:data-open:slide-in-from-bottom max-sm:data-closed:slide-out-to-bottom sm:top-1/2 sm:bottom-auto sm:max-w-2xl sm:-translate-y-1/2 sm:rounded-2xl sm:data-open:fade-in-0 sm:data-closed:fade-out-0"
				>
					<div className="flex shrink-0 items-center justify-between border-b py-2 pl-4 pr-2 sm:pl-6 sm:pr-4">
						<Dialog.Title className="text-xl font-bold text-primary">
							Classificació
						</Dialog.Title>
						<Dialog.Close asChild>
							<Button
								variant="ghost"
								size="icon"
								className="size-11 rounded-full"
								aria-label="Tancar"
							>
								<X className="size-5" />
							</Button>
						</Dialog.Close>
					</div>
					<LeaderboardBody />
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

function LeaderboardBody() {
	const live = useLeaderboard();
	const dateKey = live.dateKey ?? getTodayDateKey();

	// Reconnect on each open so stale standings are refreshed.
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
		<div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain p-4 sm:p-6 [&>*]:shrink-0 max-sm:[&_button]:min-h-11">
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
