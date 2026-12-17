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
		"layout" | "shuffledLetters" | "onHeightChange"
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

it.each(["grid", "circle", "mobile-grid"] as const)(
	"sizes every %s key label for the longest syllable",
	(layout) => {
		renderControls({
			layout,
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
	},
);

describe("PuzzleControls letter grid", () => {
	it("keeps six letters in three columns with the submit beside them", () => {
		renderControls({ layout: "grid", shuffledLetters: [..."abcdef"] });

		const grid = getLetterKeys()[0]?.parentElement;
		const submit = screen.getByRole("button", { name: "Comprovar" });

		expect(grid?.className).toContain("grid-cols-3");
		expect(grid?.children).toHaveLength(6);
		expect(grid?.contains(submit)).toBe(false);
	});

	it("puts seven letters in four columns and closes the grid with the submit", () => {
		renderControls({ layout: "grid", shuffledLetters: [..."abcdefg"] });

		const grid = getLetterKeys()[0]?.parentElement;
		const submit = screen.getByRole("button", { name: "Comprovar" });

		expect(getLetterKeys()).toHaveLength(7);
		expect(grid?.className).toContain("grid-cols-4");
		expect(grid?.children).toHaveLength(8);
		expect(grid?.lastElementChild).toBe(submit);
	});
});

describe("PuzzleControls letter wheel", () => {
	function getWheel(): HTMLElement {
		const wheel = getLetterKeys()[0]?.parentElement?.parentElement;
		if (!wheel) {
			throw new Error("Expected the letter wheel to be rendered");
		}
		return wheel;
	}

	it("keeps submit inside the wheel and compact actions after it", () => {
		renderControls({ layout: "circle", shuffledLetters: [..."abcdef"] });
		const wheel = getWheel();
		expect(
			wheel.contains(screen.getByRole("button", { name: "Comprovar" })),
		).toBe(true);
		const actions = wheel.nextElementSibling;
		for (const [index, name] of [
			"Esborrar",
			"Pista (3)",
			"Barrejar",
		].entries()) {
			const button = screen.getByRole("button", { name });
			expect(actions?.children[index]).toBe(button);
			expect(button.textContent).not.toContain(name);
		}
	});

	it("keeps six letters at full size", () => {
		renderControls({ layout: "circle", shuffledLetters: [..."abcdef"] });

		expect(getWheel().style.getPropertyValue("--circle-key")).toContain(
			"* 1.0000)",
		);
	});

	it("shrinks seven letters so the wheel keeps its footprint", () => {
		renderControls({ layout: "circle", shuffledLetters: [..."abcdefg"] });

		expect(getWheel().style.getPropertyValue("--circle-key")).toContain(
			"* 0.9029)",
		);
	});
});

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
			layout: "grid",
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
