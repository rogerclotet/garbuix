import { Check, Circle, Info, Lightbulb, LocateFixed } from "lucide-react";
import { getOptimotDefinitionUrl } from "@/lib/puzzle-helpers";
import type { QuadratWordSlot } from "@/lib/quadrat-types";
import { cn } from "@/lib/utils";

function ClueLine({ text }: { text: string }) {
	return (
		<span className="block min-w-0 pl-7 text-sm leading-relaxed text-muted-foreground wrap-anywhere font-ui">
			{text}
		</span>
	);
}

export function QuadratWordList({
	wordSlots,
	guessedWordIds,
	answers,
	clueTexts,
	clues,
}: {
	wordSlots: Pick<QuadratWordSlot, "id" | "length">[];
	guessedWordIds: number[];
	answers: Record<number, string>;
	clueTexts: Record<number, string>;
	clues?: {
		prefixes: ReadonlyMap<number, string>;
		onReplay: (wordId: number) => void;
	};
}) {
	const foundOrder = new Map(guessedWordIds.map((id, index) => [id, index]));
	// Latest find first, as in the classic list.
	const foundSlots = wordSlots
		.filter((slot) => foundOrder.has(slot.id) && answers[slot.id])
		.sort(
			(left, right) =>
				(foundOrder.get(right.id) ?? 0) - (foundOrder.get(left.id) ?? 0),
		);
	const missingSlots = wordSlots
		.filter((slot) => !foundOrder.has(slot.id))
		.sort(
			(left, right) =>
				Number(clues?.prefixes.has(right.id) ?? false) -
					Number(clues?.prefixes.has(left.id) ?? false) ||
				left.length - right.length ||
				left.id - right.id,
		);

	return (
		<div className="flex min-w-0 flex-col">
			<div className="min-w-0 px-1 pb-1">
				{missingSlots.length > 0 ? (
					<h4 className="mb-1 flex items-center justify-between text-[0.625rem] font-medium uppercase tracking-wider text-muted-foreground font-ui">
						Per descobrir{" "}
						<span className="tabular-nums">{missingSlots.length}</span>
					</h4>
				) : null}
				{missingSlots.map((slot) => {
					const prefix = clues?.prefixes.get(slot.id);
					const clueText = clueTexts[slot.id];
					const canReplay = clues !== undefined && prefix !== undefined;
					const Row = canReplay ? "button" : "div";
					return (
						<Row
							key={slot.id}
							type={canReplay ? "button" : undefined}
							className={cn(
								"flex min-w-0 flex-col border-b border-border/60 py-2 pl-2",
								canReplay &&
									"relative w-full cursor-pointer text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring before:pointer-events-none before:absolute before:inset-y-3 before:left-0 before:w-0.5 before:rounded-full before:bg-pangram",
							)}
							onClick={canReplay ? () => clues.onReplay(slot.id) : undefined}
						>
							<span className="flex min-h-9 w-full items-center gap-2">
								<span
									className={`flex size-5 shrink-0 items-center justify-center ${prefix ? "text-pangram-foreground" : "text-muted-foreground"}`}
									aria-hidden="true"
								>
									{prefix ? (
										<Lightbulb className="size-4" />
									) : (
										<Circle className="size-2" />
									)}
								</span>
								<span
									className="min-w-0 font-bold tracking-[0.3em] text-muted-foreground"
									aria-hidden="true"
								>
									{prefix ? (
										<span className="text-foreground">{prefix}</span>
									) : null}
									{"_".repeat(slot.length - (prefix ? 2 : 0))}
								</span>
								<span className="sr-only">
									{prefix
										? `Mostra al tauler la pista de ${prefix}.`
										: "Paraula per descobrir"}
								</span>
								<span className="ml-auto flex shrink-0 items-center gap-2 text-[0.625rem] text-muted-foreground font-ui">
									{slot.length} lletres
									{prefix ? (
										<LocateFixed className="size-4" aria-hidden />
									) : null}
								</span>
							</span>
							{canReplay && clueText ? <ClueLine text={clueText} /> : null}
						</Row>
					);
				})}
				{foundSlots.length > 0 ? (
					<h4
						className={`${missingSlots.length > 0 ? "mt-6" : ""} mb-1 flex items-center justify-between text-[0.625rem] font-medium uppercase tracking-wider text-muted-foreground font-ui`}
					>
						Trobades <span className="tabular-nums">{foundSlots.length}</span>
					</h4>
				) : null}
				{foundSlots.map((slot) => {
					const word = answers[slot.id]?.toUpperCase() ?? "";
					const description = clueTexts[slot.id];
					return (
						<div
							key={slot.id}
							className="flex min-w-0 flex-col border-b border-border/60 py-2 pl-2"
						>
							<div className="flex min-h-9 items-center gap-2">
								<Check
									className="size-5 shrink-0 text-primary"
									aria-hidden="true"
								/>
								<span className="min-w-0 font-semibold text-foreground tracking-wider wrap-anywhere">
									{word}
								</span>
								<a
									href={getOptimotDefinitionUrl(answers[slot.id] ?? "")}
									target="_blank"
									rel="noopener noreferrer"
									className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring lg:size-9"
									aria-label={`Consulta la definició de ${word} a l'Optimot`}
									title="Consulta la definició a l'Optimot"
								>
									<Info className="size-4" />
								</a>
								<span className="shrink-0 text-[0.625rem] text-muted-foreground font-ui">
									{slot.length} lletres
								</span>
							</div>
							{description ? <ClueLine text={description} /> : null}
						</div>
					);
				})}
			</div>
		</div>
	);
}
