import { Flame } from "lucide-react";
import type { ReactNode } from "react";

export function PuzzleCompletion({
	attempts,
	clues,
	streak = 0,
	children,
}: {
	attempts: number;
	clues: number;
	streak?: number;
	children?: ReactNode;
}) {
	return (
		<section
			className="mx-auto flex w-full max-w-lg shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2.5 sm:px-4"
			aria-label="Resultat del joc"
		>
			<div className="space-y-0.5" aria-live="polite">
				<h2 className="puzzle-heading">Joc completat!</h2>
				<p className="font-ui text-sm tabular-nums text-muted-foreground">
					{attempts} {attempts === 1 ? "intent" : "intents"}
					{" · "}
					{clues} {clues === 1 ? "pista" : "pistes"}
				</p>
				{streak >= 3 && (
					<p className="flex items-center gap-1.5 font-ui text-sm text-muted-foreground">
						<Flame className="size-4 text-primary" aria-hidden />
						Ratxa de {streak} dies
					</p>
				)}
			</div>
			{children}
		</section>
	);
}
