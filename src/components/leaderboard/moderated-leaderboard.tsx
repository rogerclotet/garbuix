import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { AdminDisplayNameHistory } from "@/components/leaderboard/display-name-history";
import { LeaderboardList } from "@/components/leaderboard/leaderboard-list";
import { LeaderboardRow } from "@/components/leaderboard/leaderboard-row";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { LeaderboardEntry } from "@/lib/leaderboard-types";
import { useLeaderboard } from "@/lib/use-leaderboard";
import { useLeaderboardViewer } from "@/lib/use-leaderboard-viewer";

type Action = {
	kind: "mark" | "undo" | "unban";
	participantId: string;
	name: string;
};

export function ModeratedLeaderboard({
	dateKey,
	entries,
	emptyMessage,
	showBans = false,
	showNameHistory = false,
	showStandings = true,
}: {
	dateKey: string;
	entries: LeaderboardEntry[];
	emptyMessage: string;
	showBans?: boolean;
	showNameHistory?: boolean;
	showStandings?: boolean;
}) {
	const { localParticipantId, refresh: refreshBoard } = useLeaderboard();
	const { viewer, refresh } = useLeaderboardViewer(dateKey, true);
	const [confirm, setConfirm] = useState<Action | null>(null);
	const [busy, setBusy] = useState(false);
	const moderator = viewer?.moderator;
	const self = viewer?.self;

	async function apply(action: Action, confirmed = false) {
		setBusy(true);
		try {
			const response = await fetch(`/api/leaderboard/${dateKey}/moderation`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					kind: action.kind,
					participantId: action.participantId,
					confirmBan: confirmed,
				}),
			});
			if (!response.ok) throw new Error("Moderation request failed");
			const payload: unknown = await response.json();
			if (
				payload &&
				typeof payload === "object" &&
				"result" in payload &&
				payload.result === "confirm-ban"
			) {
				setConfirm(action);
				return;
			}
			setConfirm(null);
			refresh();
			refreshBoard();
		} catch {
			toast.error(
				"No s’ha pogut actualitzar la classificació. Torna-ho a provar.",
			);
		} finally {
			setBusy(false);
		}
	}

	function renderModerationAvatar(
		entry: LeaderboardEntry,
		avatar: ReactNode,
		kind: Action["kind"],
	) {
		const { participantId, name } = entry;
		if (kind === "mark" && participantId === localParticipantId) return avatar;
		const strikes = moderator?.strikes[participantId] ?? 0;
		const action = { kind, participantId, name };
		return (
			<DropdownMenu>
				<div className="relative shrink-0">
					{avatar}
					<DropdownMenuTrigger
						aria-label={`Modera el resultat de ${name}`}
						className="absolute inset-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default"
						disabled={busy}
					/>
				</div>
				<DropdownMenuContent className="w-max">
					<DropdownMenuLabel>
						{strikes} {strikes === 1 ? "resultat marcat" : "resultats marcats"}
					</DropdownMenuLabel>
					<DropdownMenuItem
						variant={kind === "mark" ? "destructive" : "default"}
						onSelect={() => {
							if (kind === "unban" || (kind === "mark" && strikes >= 2)) {
								setConfirm(action);
							} else {
								void apply(action);
							}
						}}
					>
						{kind === "mark"
							? "Marca com a sospitós"
							: kind === "undo"
								? "Desfés la marca"
								: "Readmet a la classificació"}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		);
	}

	return (
		<div className="space-y-4">
			{showStandings || self?.entry ? (
				<LeaderboardList
					entries={entries}
					localParticipantId={localParticipantId}
					emptyMessage={emptyMessage}
					selfHidden={
						self?.entry ? { entry: self.entry, reason: self.reason } : undefined
					}
					renderAvatar={
						moderator
							? (entry, avatar) => renderModerationAvatar(entry, avatar, "mark")
							: undefined
					}
				/>
			) : null}
			{moderator && moderator.hidden.length > 0 ? (
				<section
					className="space-y-2 border-t border-border pt-4"
					aria-label="Resultats ocults"
				>
					<p className="text-sm font-semibold">Resultats ocults</p>
					<ul className="flex flex-col gap-1">
						{moderator.hidden.map(({ entry, reason }) => (
							<LeaderboardRow
								key={entry.participantId}
								entry={entry}
								hiddenReason={reason}
								renderAvatar={(avatar) =>
									renderModerationAvatar(
										entry,
										avatar,
										reason === "banned" ? "unban" : "undo",
									)
								}
							/>
						))}
					</ul>
				</section>
			) : null}
			{showBans && moderator && moderator.banned.length > 0 ? (
				<details className="rounded-md border border-border p-3 text-sm">
					<summary className="cursor-pointer font-semibold">
						Jugadors exclosos ({moderator.banned.length})
					</summary>
					<ul className="mt-2 divide-y divide-border">
						{moderator.banned.map(({ participantId, name }) => (
							<li
								key={participantId}
								className="flex items-center justify-between gap-2 py-1"
							>
								<span className="min-w-0 truncate">{name}</span>
								<Button
									type="button"
									variant="ghost"
									size="sm"
									disabled={busy}
									aria-label={`Readmet ${name} a la classificació`}
									onClick={() =>
										setConfirm({ kind: "unban", participantId, name })
									}
								>
									Readmet
								</Button>
							</li>
						))}
					</ul>
				</details>
			) : null}
			{showNameHistory && moderator ? (
				<AdminDisplayNameHistory participantId={localParticipantId} />
			) : null}
			<AlertDialog
				open={Boolean(confirm && moderator)}
				onOpenChange={(open) => {
					if (!open) setConfirm(null);
				}}
			>
				{confirm ? (
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>
								{confirm.kind === "unban"
									? `Readmetre ${confirm.name}?`
									: `Marcar el tercer resultat de ${confirm.name}?`}
							</AlertDialogTitle>
							<AlertDialogDescription>
								{confirm.kind === "unban"
									? "Es reiniciarà el recompte de marques i els resultats disponibles tornaran a ser públics."
									: "Aquest tercer resultat marcat exclourà el jugador de la classificació fins que el readmetis."}
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel>Cancel·la</AlertDialogCancel>
							<AlertDialogAction
								variant={confirm.kind === "unban" ? "default" : "destructive"}
								disabled={busy}
								onClick={(event) => {
									event.preventDefault();
									void apply(confirm, true);
								}}
							>
								{confirm.kind === "unban" ? "Readmet" : "Marca i exclou"}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				) : null}
			</AlertDialog>
		</div>
	);
}
