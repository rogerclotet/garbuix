import { ChartNoAxesColumn, CircleCheck, Flame, X } from "lucide-react";
import { type ReactNode, useState } from "react";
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
import type { PuzzleProgressState } from "@/lib/puzzle-types";

type Result = Pick<
	PuzzleProgressState,
	"guessCount" | "hintsUsed" | "completedAt"
>;
type CompletionProps = Result & {
	streak?: number;
	children?: ReactNode;
} & (
		| { totalWords: number; renderStats?: never }
		| {
				totalWords?: never;
				renderStats: (result: Result, close: () => void) => ReactNode;
		  }
	);

export function PuzzleCompletion({
	guessCount,
	hintsUsed,
	completedAt,
	streak = 0,
	children,
	totalWords,
	renderStats,
}: CompletionProps) {
	const [open, setOpen] = useState(false);
	const result = { guessCount, hintsUsed, completedAt };
	return (
		<section
			aria-label="Resultat del joc"
			aria-live="polite"
			className="mx-auto w-full max-w-xl shrink-0 lg:max-w-none grid grid-cols-[1fr_auto] items-center gap-y-1 border-b pb-3 lg:flex lg:gap-6 lg:pb-2"
		>
			<h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight lg:text-xl">
				<CircleCheck
					className="size-5 shrink-0 fill-primary text-background"
					aria-hidden
				/>
				Joc completat!
			</h2>
			<div className="col-span-2 row-start-2 flex flex-wrap items-center justify-between gap-x-3 max-[360px]:[&>p]:text-xs lg:flex-1 lg:justify-start lg:gap-6 lg:border-l lg:pl-6">
				<p className="font-ui text-sm tabular-nums text-muted-foreground">
					{guessCount} {guessCount === 1 ? "intent" : "intents"}
					{" · "}
					{hintsUsed} {hintsUsed === 1 ? "pista" : "pistes"}
				</p>
				{streak >= 3 && (
					<p className="flex items-center gap-1.5 font-ui text-sm text-muted-foreground">
						<Flame className="size-4 text-primary" aria-hidden />
						Ratxa de {streak} dies
					</p>
				)}

				{children}
			</div>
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
						<AlertDialogTitle className="text-lg">
							Estadístiques
						</AlertDialogTitle>
						<AlertDialogDescription>
							El teu resultat d'avui.
						</AlertDialogDescription>
					</AlertDialogHeader>

					{renderStats ? (
						renderStats(result, () => setOpen(false))
					) : (
						<PuzzleStats
							{...result}
							label="Paraules"
							value={String(totalWords)}
						/>
					)}
				</AlertDialogContent>
			</AlertDialog>
		</section>
	);
}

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

export function PuzzleStats({
	guessCount,
	hintsUsed,
	completedAt,
	label,
	value,
}: Result & { label: string; value: string | null }) {
	return (
		<div className="grid grid-cols-2 gap-2">
			<Stat
				value={String(guessCount)}
				label={guessCount === 1 ? "Intent" : "Intents"}
			/>
			<Stat
				value={String(hintsUsed)}
				label={hintsUsed === 1 ? "Pista" : "Pistes"}
			/>
			{completedAt ? (
				<Stat value={formatMadridTime(completedAt)} label="Acabat a les" />
			) : null}

			{value !== null && <Stat value={value} label={label} />}
		</div>
	);
}
