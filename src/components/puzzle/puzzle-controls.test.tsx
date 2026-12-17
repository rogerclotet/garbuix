// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PuzzleControls } from "./puzzle-controls";
import { PuzzleHintButton } from "./puzzle-hint-button";

const noop = () => {};

function renderControls(
	props: Pick<
		ComponentProps<typeof PuzzleControls>,
		"shuffledLetters" | "onHeightChange"
	>,
) {
	render(
		<PuzzleControls
			aiClueMode={false}
			canUseHint
			currentGuess=""
			hintsUsed={0}
			isComplete={false}
			onBackspace={noop}
			onHint={noop}
			onLetterClick={noop}
			onShuffle={noop}
			onSubmitGuess={noop}
			submitFeedback={null}
			runClickAction={noop}
			runPressAction={noop}
			{...props}
		/>,
	);
}

function getLetterKeys(): HTMLElement[] {
	return [...document.querySelectorAll<HTMLElement>("[data-slot=letter-key]")];
}

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("sizes every key label for the longest syllable", () => {
	renderControls({
		shuffledLetters: ["a", "pi", "mar", "tres", "la", "na"],
	});
	const keys = getLetterKeys();
	expect(keys.map((key) => key.textContent)).toEqual([
		"A",
		"PI",
		"MAR",
		"TRES",
		"LA",
		"NA",
	]);
	for (const key of keys) {
		expect(key.querySelector("span")?.style.fontSize).toContain("22.5cqi");
	}
});

it.each([
	["abcdef", "false", "3", "1.0000"],
	["abcdefg", "true", "4", "0.9029"],
])(
	"renders one set of controls for every layout with %s",
	(letters, wide, columns, scale) => {
		renderControls({ shuffledLetters: [...letters] });
		const keys = getLetterKeys();
		expect(keys).toHaveLength(letters.length);
		const grid = keys[0].parentElement;
		if (!grid) throw new Error("Missing letter grid");
		expect(grid.dataset.wide).toBe(wide);
		expect(grid.style.getPropertyValue("--key-columns")).toBe(columns);
		expect(grid.style.getPropertyValue("--key-scale")).toBe(scale);
		expect(grid.lastElementChild).toBe(
			screen.getByRole("button", { name: "Comprovar" }),
		);
		const actions = grid.nextElementSibling;
		for (const [index, name] of [
			"Esborrar",
			"Pista (3)",
			"Barrejar",
		].entries()) {
			const button = screen.getByRole("button", { name });
			expect(actions?.children[index]).toBe(button);
			expect(button.querySelector(".keypad-label")?.textContent).toBe(name);
		}
	},
);

describe("PuzzleControls height", () => {
	it("reports its height on mount without waiting for the resize observer", () => {
		// An observer that never answers stands in for the browser's, which
		// delivers its first entry only after the page has painted.
		vi.stubGlobal(
			"ResizeObserver",
			class {
				observe() {}
				disconnect() {}
			},
		);
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
			height: 225,
		} as DOMRect);
		const onHeightChange = vi.fn();

		renderControls({
			shuffledLetters: [..."abcdef"],
			onHeightChange,
		});

		expect(onHeightChange).toHaveBeenCalledWith(225);
	});
});

it("explains a short tap without spending a hint", () => {
	const info = vi.spyOn(toast, "info").mockReturnValue("hint-hold");
	const onHint = vi.fn();
	render(
		<PuzzleHintButton
			canUseHint
			label="Pista"
			description="Mantén premut per revelar una lletra"
			onHint={onHint}
		/>,
	);
	const hint = screen.getByRole("button", { name: "Pista" });
	hint.setPointerCapture = vi.fn();
	fireEvent.pointerDown(hint, { pointerType: "touch", pointerId: 1 });
	fireEvent.pointerUp(hint, { pointerType: "touch", pointerId: 1 });
	fireEvent.click(hint, { detail: 1 });
	expect(info).toHaveBeenCalledWith(
		"Mantén premut per revelar una lletra",
		expect.anything(),
	);
	expect(onHint).not.toHaveBeenCalled();
	fireEvent.click(hint, { detail: 0 });
	expect(onHint).toHaveBeenCalledTimes(1);
});
