import { LogIn } from "lucide-react";
import type { RefObject } from "react";
import { TriesHistogram } from "@/components/leaderboard/tries-histogram";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { formatMadridTime } from "@/lib/puzzle-dates";
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";
import { useLeaderboard } from "@/lib/use-leaderboard";
import { useLeaderboardViewer } from "@/lib/use-leaderboard-viewer";

type WinDialogProps = {
	open: boolean;
	triggerRef: RefObject<HTMLButtonElement | null>;
	onOpenChange: (open: boolean) => void;
	guessCount: number;
	hintsUsed: number;
	completedAt: string | null;
	userId: string | null;
	onSignIn: () => void;
};

const percentageFormat = new Intl.NumberFormat("ca", {
	style: "percent",
});

function Stat({ value, label }: { value: string; label: string }) {
	return (
		<div className="bg-muted/50 flex flex-col items-center justify-center rounded-lg border border-border/50 px-2 py-2">
			<div className="text-foreground text-xl font-semibold tabular-nums">
				{value}
			</div>
			<div className="text-muted-foreground mt-0.5 text-center text-xs uppercase tracking-wide font-ui">
				{label}
			</div>
		</div>
	);
}

export function WinDialog({
	open,
	triggerRef,
	onOpenChange,
	guessCount,
	hintsUsed,
	completedAt,
	userId,
	onSignIn,
}: WinDialogProps) {
	// Read here rather than in Daily: the leaderboard stream ticks on every
	// player's progress, and the board above shouldn't re-render for it.
	const { dateKey, entries, localParticipantId, refresh, status } =
		useLeaderboard();
	// Start the refresh before painting so the dialog opens in the loading state.
	useIsomorphicLayoutEffect(() => {
		if (open && dateKey) refresh();
	}, [open, dateKey, refresh]);

	const showLeaderboard = status === "open";
	const { viewer } = useLeaderboardViewer(
		open && showLeaderboard ? dateKey : null,
	);
	const completion = completedAt ? new Date(completedAt) : null;
	const formattedTime = completion ? formatMadridTime(completion) : null;
	const localIndex = entries.findIndex(
		(entry) =>
			entry.participantId === localParticipantId && entry.completedAt !== null,
	);
	const rankPercentage =
		localIndex >= 0 && entries.length > 1
			? Math.ceil(((localIndex + 1) * 100) / entries.length) / 100
			: null;

	return (
		<AlertDialog open={open} onOpenChange={onOpenChange}>
			<AlertDialogContent
				className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] gap-3 overflow-y-auto data-[size=default]:max-w-sm data-[size=default]:sm:max-w-md"
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					triggerRef.current?.focus();
				}}
			>
				<AlertDialogHeader>
					<AlertDialogTitle className="text-lg">Estadístiques</AlertDialogTitle>
					<AlertDialogDescription>
						El teu resultat d'avui.
					</AlertDialogDescription>
				</AlertDialogHeader>

				<div className="grid grid-cols-2 gap-2">
					<Stat
						value={String(guessCount)}
						label={guessCount === 1 ? "Intent" : "Intents"}
					/>
					<Stat
						value={String(hintsUsed)}
						label={hintsUsed === 1 ? "Pista" : "Pistes"}
					/>
					{formattedTime ? (
						<Stat value={formattedTime} label="Acabat a les" />
					) : null}
					{showLeaderboard && rankPercentage !== null ? (
						<Stat
							value={`Top ${percentageFormat.format(rankPercentage)}`}
							label="Classificació del dia"
						/>
					) : null}
				</div>

				{showLeaderboard ? (
					<TriesHistogram
						entries={entries}
						highlightTries={viewer && !viewer.self ? guessCount : null}
						selfParticipantId={localParticipantId}
					/>
				) : dateKey ? (
					<p
						role="status"
						className="text-center text-sm text-muted-foreground"
					>
						{status === "error"
							? "No s’han pogut carregar les estadístiques."
							: "Carregant les estadístiques…"}
					</p>
				) : null}

				{userId === null ? (
					<div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
						<p className="text-sm font-medium leading-tight">
							Guarda la teva ratxa
						</p>
						<p className="text-muted-foreground mt-1 text-xs leading-snug font-ui">
							Entra amb un compte per jugar des de qualsevol dispositiu.
						</p>
						<Button
							variant="outline"
							size="sm"
							className="mt-2.5 w-full gap-2 bg-background"
							onClick={() => {
								onSignIn();
							}}
						>
							<LogIn className="size-4" />
							Entrar
						</Button>
					</div>
				) : null}

				<AlertDialogFooter className="py-2">
					<AlertDialogCancel>Tancar</AlertDialogCancel>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
