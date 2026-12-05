import { useEffect, useRef, useState } from "react";
import {
	getSortedAnonymousHistoryEntries,
	hasSeenHowToPlay,
	hasSeenWelcome,
	hasSeenWordRulesAnnouncement,
	isWelcomePostponedToday,
	markWelcomeSeen,
	markWordRulesAnnouncementSeen,
} from "@/lib/puzzle-local";
import type { HistorySummaryEntry } from "@/lib/puzzle-types";
import { shouldAnnounceWordRules } from "@/lib/word-rules-announcement";
import type { DailySessionUser } from "./daily-types";
import { openHowToPlay, useHowToPlayOpen } from "./how-to-play-store";

export function useDailyOnboarding({
	activeUser,
	puzzleDateKey,
	accountHistoryEntries,
	isPresentable,
	sharePreviewOpen,
	winDialogOpen,
}: {
	activeUser: DailySessionUser;
	puzzleDateKey: string;
	accountHistoryEntries: HistorySummaryEntry[] | null;
	isPresentable: boolean;
	sharePreviewOpen: boolean;
	winDialogOpen: boolean;
}) {
	const [welcomeOpen, setWelcomeOpen] = useState(false);
	const [wordRulesAnnouncementOpen, setWordRulesAnnouncementOpen] =
		useState(false);
	const tutorialOpen = useHowToPlayOpen();
	const firstVisitChecked = useRef(false);

	useEffect(() => {
		if (!isPresentable || firstVisitChecked.current) return;
		firstVisitChecked.current = true;

		if (!hasSeenHowToPlay()) {
			openHowToPlay();
			return;
		}

		// Give the time-limited announcement priority over the welcome dialog.
		if (
			!sharePreviewOpen &&
			!winDialogOpen &&
			!hasSeenWordRulesAnnouncement() &&
			shouldAnnounceWordRules(puzzleDateKey, [
				...(accountHistoryEntries ?? []),
				...getSortedAnonymousHistoryEntries(),
			])
		) {
			markWordRulesAnnouncementSeen();
			setWordRulesAnnouncementOpen(true);
			return;
		}

		if (!activeUser && !hasSeenWelcome() && !isWelcomePostponedToday()) {
			markWelcomeSeen();
			setWelcomeOpen(true);
		}
	}, [
		activeUser,
		puzzleDateKey,
		accountHistoryEntries,
		isPresentable,
		sharePreviewOpen,
		winDialogOpen,
	]);

	return {
		welcomeOpen,
		setWelcomeOpen,
		wordRulesAnnouncementOpen,
		setWordRulesAnnouncementOpen,
		tutorialOpen,
	};
}
