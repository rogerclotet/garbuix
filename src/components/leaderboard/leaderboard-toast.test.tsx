// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LeaderboardStreamMessage } from "@/lib/leaderboard-types";
import { LeaderboardToasts } from "./leaderboard-toast";

let emit: (event: LeaderboardStreamMessage) => void;

vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("@/lib/use-leaderboard", () => ({
	useLeaderboard: () => ({
		localParticipantId: "Me",
		subscribe(listener: typeof emit) {
			emit = listener;
			return () => {};
		},
	}),
}));

function update(name: string, wordsFound: number, wordsAdded = 1) {
	emit({
		type: "update",
		dateKey: "2026-12-25",
		entry: {
			participantId: name,
			name,
			kind: "user",
			image: null,
			wordsFound,
			totalWords: 10,
			clueCount: 0,
			tryCount: wordsFound,
			completedAt: wordsFound === 10 ? "now" : null,
			updatedAt: "now",
		},
		delta: { wordsAdded, justCompleted: wordsFound === 10 },
	});
}

function notification() {
	const [message, options] = vi.mocked(toast).mock.calls.at(-1) ?? [];
	expect(options?.duration).toBe(6000);
	if (typeof message === "function") throw new Error("Expected toast content");
	return render(message).container;
}

beforeEach(() => {
	vi.useFakeTimers();
	render(<LeaderboardToasts />);
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

it("shares a fixed window and shows each player's latest progress", () => {
	update("Marta", 4);
	vi.advanceTimersByTime(4500);
	update("Jordi", 1);
	update("Marta", 6, 2);
	update("Anna", 4);
	expect(toast).not.toHaveBeenCalled();
	vi.advanceTimersByTime(500);
	expect(toast).toHaveBeenCalledTimes(1);
	const content = notification();
	expect(content.textContent).toBe(
		"Marta ha trobat 3 paraules més (6/10)Jordi ha trobat la primera paraula (1/10)Anna ha trobat una paraula més (4/10)",
	);
	expect(content.querySelector("svg")).toBeNull();

	update("Marta", 7);
	vi.advanceTimersByTime(5000);
	expect(toast).toHaveBeenCalledTimes(2);
	expect(notification().textContent).toBe(
		"Marta ha trobat una paraula més (7/10)",
	);
});

it("groups finishers first and replaces earlier progress with their completion", () => {
	update("Jordi", 5, 2);
	update("Marta", 9);
	update("Marta", 10);
	update("Anna", 10);
	expect(toast).not.toHaveBeenCalled();
	vi.advanceTimersByTime(5000);
	const content = notification();
	expect(content.textContent).toBe(
		"Marta i Anna han trobat totes les paraules!Jordi ha trobat 2 paraules més (5/10)",
	);
	expect(content.querySelector("svg.text-primary.size-4")).toBeTruthy();
});

it("summarizes busy windows and keeps a lone finisher visible", () => {
	for (const name of ["Marta", "Jordi", "Anna", "Pau"]) update(name, 3);
	vi.advanceTimersByTime(5000);
	expect(notification().textContent).toBe("4 jugadors han trobat paraules.");
	update("Marta", 10);
	for (const name of ["Jordi", "Anna", "Pau"]) update(name, 4);
	vi.advanceTimersByTime(5000);
	expect(notification().textContent).toBe(
		"Marta ha trobat totes les paraules!3 jugadors més han trobat paraules.",
	);
});

it("drops stale batches and ignores hidden, local and non-scoring updates", () => {
	update("Pau", 1);
	emit({ type: "refresh" });
	vi.advanceTimersByTime(5000);
	update("Jordi", 2);
	const visibility = vi
		.spyOn(document, "visibilityState", "get")
		.mockReturnValue("hidden");
	document.dispatchEvent(new Event("visibilitychange"));
	update("Anna", 10);
	visibility.mockReturnValue("visible");
	update("Me", 10);
	update("Marta", 2, 0);
	vi.advanceTimersByTime(5000);
	expect(toast).not.toHaveBeenCalled();
});
