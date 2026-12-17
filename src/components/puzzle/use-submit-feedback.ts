import { useCallback, useEffect, useRef, useState } from "react";
import { SUBMIT_FEEDBACK_DURATION_MS } from "@/components/puzzle/puzzle-animation-timing";
import type { PuzzleSubmitFeedback } from "@/components/puzzle/puzzle-types";
import { triggerHaptic } from "@/lib/haptics";

// The verdict on the last guess, shown over the input panel until its
// animation ends.
export function useSubmitFeedback({
	newWordDurationMs,
}: {
	newWordDurationMs?: number;
} = {}) {
	const [submitFeedback, setSubmitFeedback] =
		useState<PuzzleSubmitFeedback | null>(null);
	const submitFeedbackIdRef = useRef(0);
	const submitFeedbackResetTimerRef = useRef<number | null>(null);
	useEffect(
		() => () => {
			if (submitFeedbackResetTimerRef.current != null) {
				window.clearTimeout(submitFeedbackResetTimerRef.current);
			}
		},
		[],
	);

	const showSubmitFeedback = useCallback(
		(word: string, kind: PuzzleSubmitFeedback["kind"]) => {
			if (kind === "new_word") triggerHaptic("success");
			if (kind === "not_in_dictionary" || kind === "invalid_input")
				triggerHaptic("error");
			const duration =
				kind === "new_word" && newWordDurationMs !== undefined
					? newWordDurationMs
					: SUBMIT_FEEDBACK_DURATION_MS;
			const nextFeedbackId = submitFeedbackIdRef.current + 1;
			submitFeedbackIdRef.current = nextFeedbackId;
			setSubmitFeedback({
				id: nextFeedbackId,
				word,
				kind,
			});

			if (submitFeedbackResetTimerRef.current != null) {
				window.clearTimeout(submitFeedbackResetTimerRef.current);
			}

			submitFeedbackResetTimerRef.current = window.setTimeout(() => {
				setSubmitFeedback((current) =>
					current?.id === nextFeedbackId ? null : current,
				);
				submitFeedbackResetTimerRef.current = null;
			}, duration);
		},
		[newWordDurationMs],
	);

	const clearSubmitFeedback = useCallback(() => {
		if (submitFeedbackResetTimerRef.current != null) {
			window.clearTimeout(submitFeedbackResetTimerRef.current);
			submitFeedbackResetTimerRef.current = null;
		}
		setSubmitFeedback(null);
	}, []);

	return { submitFeedback, showSubmitFeedback, clearSubmitFeedback };
}
