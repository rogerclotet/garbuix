import { useCallback, useEffect, useState } from "react";
import {
	type LeaderboardViewer,
	leaderboardViewerSchema,
} from "@/lib/leaderboard-types";
import { useLeaderboard } from "@/lib/use-leaderboard";

export function useLeaderboardViewer(dateKey: string | null, manage = false) {
	const { localParticipantId, revision } = useLeaderboard();
	const key = JSON.stringify([dateKey, localParticipantId, revision]);
	const [current, setCurrent] = useState<{
		key: string;
		viewer: LeaderboardViewer;
	}>();
	const [attempt, setAttempt] = useState(0);
	const viewer = current?.key === key ? current.viewer : undefined;
	const refresh = useCallback(() => setAttempt((value) => value + 1), []);
	const watch = manage && Boolean(viewer?.moderator || viewer?.self);

	// Start a fresh request when the authenticated viewer or board changes.
	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt triggers an explicit refresh.
	useEffect(() => {
		if (!dateKey) return;
		const controller = new AbortController();
		fetch(`/api/leaderboard/${dateKey}/view${manage ? "?manage=1" : ""}`, {
			signal: controller.signal,
			cache: "no-store",
		})
			.then(async (response) => {
				if (!response.ok) return;
				const payload = leaderboardViewerSchema.parse(await response.json());
				if (!controller.signal.aborted) setCurrent({ key, viewer: payload });
			})
			.catch(() => {});
		return () => controller.abort();
	}, [dateKey, key, manage, attempt]);

	// Hidden progress never goes down the public stream. Only those viewing
	// hidden rows need to poll for their updates.
	useEffect(() => {
		if (!watch) return;
		const timer = window.setInterval(() => {
			if (document.visibilityState === "visible") refresh();
		}, 15_000);
		return () => window.clearInterval(timer);
	}, [watch, refresh]);

	return { viewer, refresh };
}
