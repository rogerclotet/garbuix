import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { readAnonDeviceId } from "@/lib/anon-session.server";
import { getHelpGivenRecords } from "@/lib/clue-request.server";
import { anonParticipantId } from "@/lib/leaderboard-types";
import { getTodayDateKey } from "@/lib/puzzle-dates";
import { getSessionUserData } from "@/lib/puzzle-service.server";

export const getClueRequestsRootData = createServerFn({
	method: "POST",
}).handler(async () => {
	setResponseHeader("Cache-Control", "private, no-store");
	const sessionUser = await getSessionUserData();
	const dateKey = getTodayDateKey();
	const guestDeviceId = sessionUser ? null : readAnonDeviceId(getRequest());
	const participantId =
		sessionUser?.id ??
		(guestDeviceId ? anonParticipantId(guestDeviceId) : null);
	const initialHelpGiven = participantId
		? await getHelpGivenRecords(participantId, dateKey)
		: [];
	return { sessionUser, dateKey, initialHelpGiven };
});
