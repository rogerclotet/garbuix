// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LeaderboardList } from "@/components/leaderboard/leaderboard-list";
import type { LeaderboardEntry } from "@/lib/leaderboard-types";

function buildEntries(count: number): LeaderboardEntry[] {
	return Array.from({ length: count }, (_, index) => ({
		participantId: `user:${index + 1}`,
		kind: "user",
		name: `Jugador ${index + 1}`,
		image: null,
		wordsFound: 15 - index,
		totalWords: 15,
		clueCount: 0,
		tryCount: 10,
		completedAt: null,
		updatedAt: "2026-04-11T10:00:00.000Z",
	}));
}

function visibleRanks(): string[] {
	return screen
		.getAllByRole("listitem")
		.map((row) => row.querySelector("span")?.textContent ?? "");
}

afterEach(cleanup);

describe("LeaderboardList", () => {
	it("shows every row when they fit in the top ten", () => {
		render(<LeaderboardList entries={buildEntries(10)} />);

		expect(screen.getAllByRole("listitem")).toHaveLength(10);
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("shows the top rows until the reader expands the list", () => {
		render(<LeaderboardList entries={buildEntries(12)} />);

		expect(visibleRanks()).toEqual([
			"1",
			"2",
			"3",
			"4",
			"5",
			"6",
			"7",
			"8",
			"9",
			"10",
		]);

		fireEvent.click(
			screen.getByRole("button", { name: "Mostra tots els resultats" }),
		);

		expect(screen.getAllByRole("listitem")).toHaveLength(12);
		fireEvent.click(
			screen.getByRole("button", { name: "Mostra menys resultats" }),
		);
		expect(screen.getAllByRole("listitem")).toHaveLength(10);
	});

	it("shows the reader and their neighbors after a gap in the ranks", () => {
		render(
			<LeaderboardList
				entries={buildEntries(30)}
				localParticipantId="user:23"
			/>,
		);

		expect(visibleRanks()).toEqual([
			"1",
			"2",
			"3",
			"4",
			"5",
			"6",
			"7",
			"8",
			"9",
			"10",
			"21",
			"22",
			"23",
			"24",
			"25",
		]);
		expect(
			screen.getByRole("listitem", { current: true }).textContent,
		).toContain("Jugador 23");
		expect(screen.getByText("10 resultats omesos")).toBeTruthy();

		fireEvent.click(
			screen.getByRole("button", { name: "Mostra tots els resultats" }),
		);
		expect(screen.getAllByRole("listitem")).toHaveLength(30);
		expect(screen.queryByText("10 resultats omesos")).toBeNull();
	});

	it("leaves the top rows alone when the reader is already in them", () => {
		render(
			<LeaderboardList
				entries={buildEntries(30)}
				localParticipantId="user:4"
			/>,
		);

		expect(visibleRanks()).toEqual([
			"1",
			"2",
			"3",
			"4",
			"5",
			"6",
			"7",
			"8",
			"9",
			"10",
		]);
	});

	it.each([
		{ rank: 10, lastVisibleRank: 12 },
		{ rank: 12, lastVisibleRank: 14 },
		{ rank: 13, lastVisibleRank: 15 },
	])(
		"joins nearby ranks to the top ten for rank $rank",
		({ rank, lastVisibleRank }) => {
			render(
				<LeaderboardList
					entries={buildEntries(30)}
					localParticipantId={`user:${rank}`}
				/>,
			);

			expect(visibleRanks()).toEqual(
				Array.from({ length: lastVisibleRank }, (_, index) =>
					String(index + 1),
				),
			);
			expect(screen.queryByText(/om[eè]s/)).toBeNull();
		},
	);

	it("shows only available neighbors at the bottom and hides the button if all ranks fit", () => {
		render(
			<LeaderboardList
				entries={buildEntries(13)}
				localParticipantId="user:13"
			/>,
		);

		expect(visibleRanks()).toHaveLength(13);
		expect(screen.queryByRole("button")).toBeNull();
	});
});
