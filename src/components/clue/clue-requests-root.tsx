import { getRouteApi } from "@tanstack/react-router";
import { type PropsWithChildren, useEffect, useState } from "react";
import { useAnonParticipantId } from "@/lib/anon-participant-store";
import {
	type AnonClueCredentials,
	ClueRequestsProvider,
} from "@/lib/use-clue-requests";
import { useMiniRoute } from "@/lib/use-mini-route";
import { useTodayDateKey } from "@/lib/use-today-date-key";

const rootRoute = getRouteApi("__root__");

export function ClueRequestsRoot({ children }: PropsWithChildren) {
	const mini = useMiniRoute();
	const rootData = rootRoute.useLoaderData();
	const sessionUser = rootData.sessionUser;
	const dateKey = useTodayDateKey(rootData.dateKey);
	const [anonCredentials, setAnonCredentials] =
		useState<AnonClueCredentials | null>(null);

	useEffect(() => {
		setAnonCredentials(sessionUser?.id ? null : { isGuest: true });
	}, [sessionUser?.id]);

	// Null for a guest until the server's first response reports the id it
	// minted for them; the provider opens the stream regardless, which is one of
	// the ways that id arrives.
	const anonParticipantId = useAnonParticipantId();
	const localUserId = sessionUser?.id ?? anonParticipantId;

	// Remount per player as well as per day: received clues belong to whoever
	// asked, so signing in or out must not carry them over to the next player.
	return (
		<ClueRequestsProvider
			key={`${dateKey}:${sessionUser?.id ?? "guest"}`}
			dateKey={dateKey}
			localUserId={localUserId}
			initialHelpGiven={
				dateKey === rootData.dateKey ? rootData.initialHelpGiven : undefined
			}
			anonCredentials={sessionUser?.id ? null : anonCredentials}
			enabled={dateKey != null && !mini}
		>
			{children}
		</ClueRequestsProvider>
	);
}
