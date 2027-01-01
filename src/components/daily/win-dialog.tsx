import { ChartNoAxesColumn, X } from "lucide-react";
import { useEffect } from "react";
import { TriesHistogram } from "@/components/leaderboard/tries-histogram";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { formatMadridTime } from "@/lib/puzzle-dates";
import { useDialogNavigation } from "@/lib/use-dialog-navigation";
import { useLeaderboard } from "@/lib/use-leaderboard";
import { useLeaderboardViewer } from "@/lib/use-leaderboard-viewer";
import { SaveProgressPrompt } from "./daily-prompts";

type WinDialogProps = {
	guessCount: number;
	hintsUsed: number;
	completedAt: string | null;
	showSignIn: boolean;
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
	guessCount,
	hintsUsed,
	completedAt,
	showSignIn,
	onSignIn,
}: WinDialogProps) {
	const { open, setOpen } = useDialogNavigation("estadistiques");
	// Read here rather than in Daily: the leaderboard stream ticks on every
	// player's progress, and the board above shouldn't re-render for it.
	const { dateKey, entries, localParticipantId, refresh } = useLeaderboard();
	useEffect(() => {
		if (open && dateKey) refresh();
	}, [open, dateKey, refresh]);

	const { viewer } = useLeaderboardViewer(open ? dateKey : null);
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
		<AlertDialog open={open} onOpenChange={setOpen}>
			<AlertDialogTrigger asChild>
				<Button
					variant="ghost"
					className="min-h-11 text-primary font-bold max-[360px]:px-1 max-[360px]:text-xs"
				>
					<ChartNoAxesColumn strokeWidth={3} aria-hidden />
					Estadístiques
				</Button>
			</AlertDialogTrigger>

			<AlertDialogContent className="gap-3 max-[360px]:gap-1.5 data-[size=default]:max-w-sm data-[size=default]:sm:max-w-md">
				<AlertDialogCancel
					variant="ghost"
					size="icon"
					aria-label="Tancar"
					className="absolute right-2 top-2 size-11 rounded-full"
				>
					<X className="size-5" />
				</AlertDialogCancel>
				<AlertDialogHeader className="px-8 sm:pl-0">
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
					{rankPercentage !== null ? (
						<Stat
							value={`Top ${percentageFormat.format(rankPercentage)}`}
							label="Classificació del dia"
						/>
					) : null}
				</div>

				<TriesHistogram
					entries={entries}
					highlightTries={viewer && !viewer.self ? guessCount : null}
					selfParticipantId={localParticipantId}
					animateUpdates
				/>

				{showSignIn && (
					<SaveProgressPrompt
						onSignIn={() => {
							setOpen(false);
							onSignIn();
						}}
					/>
				)}
			</AlertDialogContent>
		</AlertDialog>
	);
}
