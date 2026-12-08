import { Check, Flame } from "lucide-react";
import type { ReactNode } from "react";

type CompletionRecap =
	| { kind: "stars"; stars: ReactNode }
	| { kind: "stats"; attempts: number; clues: number; streak: number };

export function PuzzleCompletion({
	justCompleted,
	recap,
	actions,
}: {
	justCompleted: boolean;
	recap: CompletionRecap;
	actions?: ReactNode;
}) {
	return (
		<section
			className="mx-auto w-full max-w-lg shrink-0 py-2.5"
			aria-label="Resultat del joc"
		>
			<div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
				<div className="flex items-start gap-3" aria-live="polite">
					<div
						className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"
						aria-hidden
					>
						<Check className="size-5" strokeWidth={2.5} />
					</div>
					<div className="space-y-0.5">
						{justCompleted ? (
							<p className="text-xs font-semibold text-primary">Felicitats!</p>
						) : null}
						<h2 className="text-xl leading-tight font-extrabold tracking-tight">
							Joc completat!
						</h2>
						{recap.kind === "stats" ? (
							<>
								<p className="text-sm text-muted-foreground font-ui">
									{recap.attempts} {recap.attempts === 1 ? "intent" : "intents"}{" "}
									· {recap.clues} {recap.clues === 1 ? "pista" : "pistes"}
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
				</div>
				{actions}
			</div>
		</section>
	);
}
