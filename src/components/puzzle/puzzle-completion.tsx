import { Flame } from "lucide-react";
import type { ReactNode } from "react";

type CompletionRecap =
	| { kind: "stars"; stars: ReactNode }
	| { kind: "stats"; attempts: number; clues: number; streak: number };

export function PuzzleCompletion({
	recap,
	actions,
}: {
	recap: CompletionRecap;
	actions?: ReactNode;
}) {
	return (
		<section
			className="mx-auto w-full max-w-lg shrink-0 rounded-lg border border-border/60 px-3 py-2.5"
			aria-label="Resultat del joc"
		>
			<div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
				<div className="space-y-0.5" aria-live="polite">
					<h2 className="text-xl leading-tight font-extrabold tracking-tight">
						Joc completat!
					</h2>
					{recap.kind === "stats" ? (
						<>
							<p className="text-sm text-muted-foreground font-ui">
								{recap.attempts} {recap.attempts === 1 ? "intent" : "intents"}
								{" · "}
								{recap.clues} {recap.clues === 1 ? "pista" : "pistes"}
							</p>
							{recap.streak >= 3 ? (
								<p className="flex items-center gap-1.5 text-sm text-muted-foreground font-ui">
									<Flame className="size-4 text-primary" aria-hidden />
									Ratxa de {recap.streak} dies
								</p>
							) : null}
						</>
					) : (
						recap.stars
					)}
				</div>
				{actions}
			</div>
		</section>
	);
}
