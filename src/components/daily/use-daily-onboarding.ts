import { useEffect, useRef, useState } from "react";
import { useInstallPlatform } from "@/components/install-instructions";

// Respect dismissals of the former welcome dialog, including timestamp values.
const SAVE_KEY = "paraules-welcome-seen-v1";
const INSTALL_KEY = "garbuix-install-prompt-v1";

function canOffer(key: string) {
	try {
		return !window.localStorage.getItem(key);
	} catch {
		return false;
	}
}

function rememberPrompt(key: string) {
	try {
		window.localStorage.setItem(key, "1");
	} catch {
		// Dismissal still works for the current visit.
	}
}

function rememberInstallPrompt() {
	rememberPrompt(INSTALL_KEY);
}

export function useDailyOnboarding({
	firstWin,
	playedDays,
}: {
	firstWin: boolean;
	playedDays: number;
}) {
	const [savePrompt, setSavePrompt] = useState<
		"unseen" | "visible" | "dismissed"
	>("unseen");
	const platform = useInstallPlatform(rememberInstallPrompt);
	const [showInstall, setShowInstall] = useState(false);
	const installPlatform = showInstall ? platform : null;

	useEffect(() => {
		if (firstWin && canOffer(SAVE_KEY)) {
			rememberPrompt(SAVE_KEY);
			setSavePrompt("visible");
		}
	}, [firstWin]);

	useEffect(() => {
		if (playedDays >= 3 && !firstWin && platform && canOffer(INSTALL_KEY))
			setShowInstall(true);
	}, [playedDays, firstWin, platform]);

	// The word list can start below the mobile viewport.
	const installRef = useRef<HTMLElement>(null);
	useEffect(() => {
		const card = installRef.current;
		if (!installPlatform || !card) return;
		if (typeof IntersectionObserver === "undefined") {
			rememberPrompt(INSTALL_KEY);
			return;
		}
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.intersectionRatio < 0.5) return;
				rememberPrompt(INSTALL_KEY);
				observer.disconnect();
			},
			{ threshold: 0.5 },
		);
		observer.observe(card);
		return () => observer.disconnect();
	}, [installPlatform]);

	return {
		installRef,
		savePrompt,
		dismissSave: () => setSavePrompt("dismissed"),
		installPlatform,
		dismissInstall: () => {
			rememberPrompt(INSTALL_KEY);
			setShowInstall(false);
		},
	};
}
