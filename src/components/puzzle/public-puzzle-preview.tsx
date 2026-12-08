import type { ReactNode } from "react";
import { SOCIAL_CARDS } from "@/components/meta";
import { type PuzzleBoard, PuzzleGrid } from "@/components/puzzle/puzzle-grid";
import type { GameMode } from "@/lib/use-rendered-route";

export function PublicPuzzlePreview({
	title,
	instructions,
	input,
	synchronizing,
	children,
}: {
	title: string;
	instructions: string;
	input?: { label: string; tiles: readonly string[] };
	synchronizing: boolean;
	children: ReactNode;
}) {
	return (
		<section className="mx-auto flex h-full max-w-5xl flex-col gap-4 px-3 pt-2 pb-4 sm:px-4 sm:pt-3 lg:px-8 lg:pt-4 lg:pb-8">
			<div className="shrink-0">
				<h2 className="text-base font-bold">{title}</h2>
				<p className="text-sm">{instructions}</p>
				{input ? (
					<p className="text-sm text-muted-foreground">
						{input.label}: {input.tiles.join(", ").toLocaleUpperCase("ca")}
					</p>
				) : null}
				<noscript>
					<p className="text-sm">Activa JavaScript per jugar.</p>
				</noscript>
			</div>
			{children}
			{synchronizing ? (
				<p role="status" className="text-sm text-muted-foreground">
					Sincronitzant el teu progrés…
				</p>
			) : null}
		</section>
	);
}

const crosswordPreviews = {
	regular: {
		instructions: "Forma paraules per completar el tauler.",
		inputLabel: "Lletres del dia",
		layout: "lg:mr-80 xl:mr-[22rem]",
	},
	mini: {
		instructions: "Forma cinc paraules amb les lletres del dia.",
		inputLabel: "Lletres del dia",
		layout:
			"mx-auto w-full max-w-xs [--max-cell-size:2.5rem] lg:ml-0 lg:mr-auto lg:max-w-sm lg:[--max-cell-size:3.5rem]",
	},
	syllables: {
		instructions: "Combina síl·labes per trobar cinc paraules.",
		inputLabel: "Síl·labes del dia",
		layout:
			"mx-auto w-full max-w-xs [--max-cell-size:3.5rem] lg:ml-0 lg:mr-auto lg:max-w-sm lg:[--max-cell-size:4rem]",
	},
};

// Render only the public crossword. The interactive view waits for progress
// and its decoded letters to arrive together.
export function PublicCrosswordPreview({
	game,
	puzzle,
	synchronizing,
}: {
	game: Exclude<GameMode, "quadrat">;
	puzzle: PuzzleBoard & { letters: readonly string[] };
	synchronizing: boolean;
}) {
	const { instructions, inputLabel, layout } = crosswordPreviews[game];
	return (
		<PublicPuzzlePreview
			title={SOCIAL_CARDS[game].subtitle}
			instructions={instructions}
			input={{ label: inputLabel, tiles: puzzle.letters }}
			synchronizing={synchronizing}
		>
			<div className={`flex min-h-0 flex-1 ${layout}`}>
				<PuzzleGrid
					fitHeight
					puzzle={puzzle}
					revealedCells={new Set()}
					cellLetters={new Map()}
					highlightedWordId={null}
				/>
			</div>
		</PublicPuzzlePreview>
	);
}
