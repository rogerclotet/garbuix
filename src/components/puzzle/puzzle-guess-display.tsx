import { Check, CircleAlert, Plus, RotateCcw } from "lucide-react";
import { type ComponentPropsWithRef, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
	HELD_FOUND_WORD_MS,
	SUBMIT_FEEDBACK_DURATION_MS,
} from "./puzzle-animation-timing";
import type { PuzzleSubmitFeedback } from "./puzzle-types";

export type GuessInputProps = ComponentPropsWithRef<"input">;

function usePrefersReducedMotion(): boolean {
	const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

	useEffect(() => {
		if (
			typeof window === "undefined" ||
			typeof window.matchMedia !== "function"
		) {
			return;
		}

		const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
		const updateReducedMotion = () => {
			setPrefersReducedMotion(mediaQuery.matches);
		};

		updateReducedMotion();
		mediaQuery.addEventListener("change", updateReducedMotion);

		return () => {
			mediaQuery.removeEventListener("change", updateReducedMotion);
		};
	}, []);

	return prefersReducedMotion;
}

// Keep the submitted word in place as the origin of the flying letters.
export function PuzzleGuessDisplay({
	currentGuess,
	guessInput,
	submitFeedback,
	mini = false,
	quadrat = false,
	className,
}: {
	currentGuess: string;
	guessInput?: GuessInputProps;
	submitFeedback: PuzzleSubmitFeedback | null;
	mini?: boolean;
	// Match the longer board highlight in Quadrat.
	quadrat?: boolean;
	className?: string;
}) {
	const prefersReducedMotion = usePrefersReducedMotion();
	const heldFoundWord = quadrat && submitFeedback?.kind === "new_word";
	const verdict =
		submitFeedback &&
		{
			new_word: {
				icon: Check,
				label: "Paraula trobada",
				tone: "text-success",
			},
			already_found: {
				icon: RotateCcw,
				label: "Ja l’has trobada",
				tone: "text-foreground",
			},
			valid_but_not_in_puzzle: {
				icon: mini ? CircleAlert : Plus,
				label: mini ? "Fora del joc" : "Paraula extra",
				tone: "text-bonus",
			},
			not_in_dictionary: {
				icon: CircleAlert,
				label: "No és al diccionari",
				tone: "text-destructive",
			},
			invalid_input: {
				icon: CircleAlert,
				label: "Entrada no vàlida",
				tone: "text-destructive",
			},
		}[submitFeedback.kind];

	return (
		<div
			className={cn(
				"relative w-full h-9 sm:h-12 border-b-2 border-primary/60",
				className,
			)}
		>
			<div className="absolute inset-0 flex items-center justify-center text-center text-xl font-bold tracking-widest uppercase sm:text-3xl">
				{guessInput ? (
					<input
						{...guessInput}
						type="text"
						data-slot="current-guess"
						aria-label="Paraula"
						inputMode="none"
						autoComplete="off"
						spellCheck={false}
						className={cn(
							"h-full w-full bg-transparent text-center uppercase outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary/60",
							!mini && !quadrat && "pointer-fine:caret-transparent",
						)}
					/>
				) : (
					<span className="truncate" data-slot="current-guess">
						{currentGuess}
					</span>
				)}
				<span aria-live="polite" aria-atomic="true">
					{submitFeedback && verdict && (
						<span
							key={submitFeedback.id}
							data-feedback-kind={submitFeedback.kind}
							data-reduced-motion={prefersReducedMotion ? "true" : "false"}
							data-slot="submit-feedback"
							className={cn(
								"pointer-events-none absolute inset-0 z-10 flex items-center justify-center",
								"held-found-word",
								verdict.tone,
								prefersReducedMotion && "daily-submit-feedback-reduced-motion",
							)}
							style={{
								animationDuration: `${
									heldFoundWord
										? HELD_FOUND_WORD_MS
										: SUBMIT_FEEDBACK_DURATION_MS
								}ms`,
							}}
						>
							<span data-slot="submitted-word" className="truncate">
								{submitFeedback.word}
							</span>
							{submitFeedback.kind === "new_word" ? (
								<>
									<Check
										className="guess-check ml-1 size-4 shrink-0"
										strokeWidth={3}
										aria-hidden
									/>
									<span className="sr-only"> · {verdict.label}</span>
								</>
							) : (
								<span className="guess-verdict absolute bottom-full mb-1 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-popover px-3 py-1 font-ui text-sm font-semibold tracking-normal normal-case shadow-sm">
									<verdict.icon
										className="size-4 shrink-0"
										strokeWidth={2.5}
										aria-hidden
									/>
									{verdict.label}
								</span>
							)}
						</span>
					)}
				</span>
			</div>
		</div>
	);
}
