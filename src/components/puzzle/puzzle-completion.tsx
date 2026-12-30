import { CircleCheck, Flame } from "lucide-react";
import type { ReactNode } from "react";

type CompletionProps = {
	guessCount: number;
	hintsUsed: number;
	streak?: number;
	children?: ReactNode;
};

export function PuzzleCompletion({
	guessCount,
	hintsUsed,
	streak = 0,
	children,
}: CompletionProps) {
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
			</div>
			{children}
		</section>
	);
}
