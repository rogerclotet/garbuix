// @vitest-environment jsdom

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PuzzleTutorialPrompt } from "./puzzle-tutorial-prompt";

const openTutorial = vi.fn();
const tutorialUnseen = () => false;

function tutorialPrompt(game: "regular" | "quadrat" = "regular") {
	return (
		<PuzzleTutorialPrompt
			game={game}
			hasSeenTutorial={tutorialUnseen}
			onClick={openTutorial}
		/>
	);
}

const tutorialButton = () =>
	screen.queryByRole("button", { name: "Com s'hi juga" });

beforeEach(() => {
	localStorage.clear();
	vi.useFakeTimers();
	openTutorial.mockClear();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

it("expires 20 seconds after the first visit even if the puzzle was reloaded", () => {
	const first = render(tutorialPrompt());
	expect(tutorialButton()).toBeTruthy();
	act(() => vi.advanceTimersByTime(15_000));
	first.unmount();

	const second = render(tutorialPrompt());
	act(() => vi.advanceTimersByTime(4_999));
	expect(tutorialButton()).toBeTruthy();
	act(() => vi.advanceTimersByTime(1));
	expect(tutorialButton()).toBeNull();
	second.unmount();

	render(tutorialPrompt());
	expect(tutorialButton()).toBeNull();
	expect(openTutorial).not.toHaveBeenCalled();
});

it("remembers a dismissal for that game and still offers the other tutorial", () => {
	const first = render(tutorialPrompt());
	fireEvent.click(
		screen.getByRole("button", { name: "Amaga el suggeriment del tutorial" }),
	);
	expect(tutorialButton()).toBeNull();
	expect(openTutorial).not.toHaveBeenCalled();
	first.unmount();

	render(tutorialPrompt());
	expect(tutorialButton()).toBeNull();
	render(tutorialPrompt("quadrat"));
	expect(tutorialButton()).toBeTruthy();
});

it("keeps the prompt while a player has focused it past the expiry", () => {
	render(tutorialPrompt());
	const button = screen.getByRole("button", { name: "Com s'hi juga" });
	act(() => button.focus());
	act(() => vi.advanceTimersByTime(20_000));
	expect(tutorialButton()).toBe(button);
	act(() => button.blur());
	expect(tutorialButton()).toBeNull();
});

it("hides after opening the tutorial by choice", () => {
	const first = render(tutorialPrompt());
	fireEvent.click(screen.getByRole("button", { name: "Com s'hi juga" }));
	expect(openTutorial).toHaveBeenCalledOnce();
	expect(tutorialButton()).toBeNull();
	first.unmount();

	render(tutorialPrompt());
	expect(tutorialButton()).toBeNull();
});

it("skips the prompt when the player has already seen the tutorial", () => {
	render(
		<PuzzleTutorialPrompt
			game="regular"
			hasSeenTutorial={() => true}
			onClick={openTutorial}
		/>,
	);
	expect(tutorialButton()).toBeNull();
});
