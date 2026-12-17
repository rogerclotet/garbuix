import { isVibrationEnabled } from "@/lib/anon-identity";

const patterns = {
	tap: 14,
	submit: 18,
	success: [14, 28, 20],
	error: [24, 32, 16],
};

export function supportsVibration() {
	return (
		typeof navigator !== "undefined" && typeof navigator.vibrate === "function"
	);
}

export function triggerHaptic(action: keyof typeof patterns = "tap") {
	if (!supportsVibration() || !isVibrationEnabled()) return;
	navigator.vibrate(patterns[action]);
}
