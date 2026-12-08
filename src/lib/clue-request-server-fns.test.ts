import { beforeEach, expect, it, vi } from "vitest";

const {
	getSessionUserData,
	readAnonDeviceId,
	getHelpGivenRecords,
	setResponseHeader,
} = vi.hoisted(() => ({
	getSessionUserData: vi.fn(),
	readAnonDeviceId: vi.fn(),
	getHelpGivenRecords: vi.fn(),
	setResponseHeader: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
	createServerFn: () => ({ handler: (handler: unknown) => handler }),
}));
vi.mock("@tanstack/react-start/server", () => ({
	getRequest: () => new Request("https://garbuix.cat/"),
	setResponseHeader,
}));
vi.mock("@/lib/puzzle-service.server", () => ({ getSessionUserData }));
vi.mock("@/lib/anon-session.server", () => ({ readAnonDeviceId }));
vi.mock("@/lib/clue-request.server", () => ({ getHelpGivenRecords }));

import { getClueRequestsRootData } from "./clue-request-server-fns";
import { anonParticipantId } from "./leaderboard-types";
import { getTodayDateKey } from "./puzzle-dates";

const helped = {
	requesterId: "asker-1",
	requesterName: "Anna",
	wordId: 3,
	text: "El que tens al teu voltant",
	at: "2026-06-11T08:00:00.000Z",
};

beforeEach(() => {
	vi.resetAllMocks();
	getSessionUserData.mockResolvedValue(null);
	readAnonDeviceId.mockReturnValue(null);
	getHelpGivenRecords.mockResolvedValue([helped]);
});

it("loads the signed-in player's help records with the initial session", async () => {
	const sessionUser = { id: "user-1" };
	getSessionUserData.mockResolvedValue(sessionUser);

	await expect(getClueRequestsRootData()).resolves.toEqual({
		sessionUser,
		dateKey: getTodayDateKey(),
		initialHelpGiven: [helped],
	});
	expect(getHelpGivenRecords).toHaveBeenCalledWith("user-1", getTodayDateKey());
	expect(readAnonDeviceId).not.toHaveBeenCalled();
	expect(setResponseHeader).toHaveBeenCalledWith(
		"Cache-Control",
		"private, no-store",
	);
});

it("loads a returning guest's help records using their verified cookie", async () => {
	readAnonDeviceId.mockReturnValue("device-1");

	expect((await getClueRequestsRootData()).initialHelpGiven).toEqual([helped]);
	expect(getHelpGivenRecords).toHaveBeenCalledWith(
		anonParticipantId("device-1"),
		getTodayDateKey(),
	);
});

it("does not load another player's records for a visitor without an identity", async () => {
	expect((await getClueRequestsRootData()).initialHelpGiven).toEqual([]);
	expect(getHelpGivenRecords).not.toHaveBeenCalled();
});
