import { describe, expect, it } from "vitest";
import { measurePuzzleCard, type PuzzleCardInput } from "@/lib/puzzle-card";

type ClassicPuzzleCard = Extract<PuzzleCardInput, { kind: "classic" }>;

function card(overrides: Partial<ClassicPuzzleCard> = {}): ClassicPuzzleCard {
	return {
		kind: "classic",
		rows: 3,
		cols: 2,
		gridMask: [
			[{}, null],
			[{}, {}],
			[{}, null],
		],
		letters: ["a", "b", "c", "d", "e", "f"],
		revealedCells: new Set(),
		dateKey: "2026-03-11",
		stats: [],
		...overrides,
	};
}

describe("measurePuzzleCard", () => {
	it("keeps narrow boards square with room for the header", () => {
		const narrow = measurePuzzleCard(card());
		expect(narrow).toEqual({ width: 488, height: 488 });
	});

	it.each([{ rows: 15 }, { cols: 15 }])(
		"fits large crosswords inside a square",
		(dimensions) => {
			expect(measurePuzzleCard(card(dimensions))).toEqual({
				width: 600,
				height: 600,
			});
		},
	);

	it("adds room for the letters below the board", () => {
		const withLetters = measurePuzzleCard(card({ rows: 7 }));
		const withoutLetters = measurePuzzleCard(card({ rows: 7, letters: [] }));

		expect(withLetters.height).toBeGreaterThan(withoutLetters.height);
	});

	it("adds room for stats only when there are any", () => {
		const plain = measurePuzzleCard(card({ rows: 7 }));
		const withStats = measurePuzzleCard(
			card({ rows: 7, stats: [{ value: "12", label: "Intents" }] }),
		);

		expect(withStats.height).toBeGreaterThan(plain.height);
		expect(withStats.width).toBe(withStats.height);
	});

	it("keeps the complete Quadrat card square", () => {
		expect(
			measurePuzzleCard({
				kind: "quadrat",
				puzzle: {
					dateKey: "2026-12-08",
					letters: [],
					cellUses: [],
					connections: [],
				},
				stats: [
					{ value: "19", label: "Intents" },
					{ value: "2", label: "Pistes" },
				],
			}),
		).toEqual({ width: 517, height: 517 });
	});
});
