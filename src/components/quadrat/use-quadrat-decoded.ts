import { useEffect, useReducer, useState } from "react";
import type { PuzzleFrame } from "@/lib/puzzle-frame";
import type { PuzzleProgressState } from "@/lib/puzzle-types";
import { decodeQuadratReveals } from "@/lib/quadrat-client";
import type { QuadratPuzzlePublic } from "@/lib/quadrat-types";
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";

type QuadratFrame = PuzzleFrame<
	Awaited<ReturnType<typeof decodeQuadratReveals>>
>;
type QuadratDecodedFrame = QuadratFrame & { progressKey: string };

// Publishes progress together with the words and paths it unlocks. While an
// update decodes, the previous frame stays up so counts and the word list
// never disagree.
export function useQuadratDecoded({
	puzzle,
	progress,
	enabled,
	initialFrame,
}: {
	puzzle: QuadratPuzzlePublic;
	progress: PuzzleProgressState;
	enabled: boolean;
	initialFrame: QuadratFrame | null;
}) {
	const progressKey = JSON.stringify(progress);
	const [frame, setFrame] = useState<QuadratDecodedFrame | null>(() =>
		initialFrame
			? { ...initialFrame, progressKey: JSON.stringify(initialFrame.progress) }
			: null,
	);
	const [failedKey, setFailedKey] = useState<string | null>(null);
	const [attempt, retry] = useReducer((value: number) => value + 1, 0);
	const needsDecoding =
		progress.guessedWordIds.length > 0 || progress.clueWordIds.length > 0;
	const matchesProgress = frame?.progressKey === progressKey;

	// A fresh board has nothing to open, so it paints on the first frame.
	useIsomorphicLayoutEffect(() => {
		if (!enabled || needsDecoding) return;
		setFrame((current) =>
			current?.progressKey === progressKey
				? current
				: { progressKey, progress, answers: {}, paths: {}, clueStarts: {} },
		);
	}, [enabled, needsDecoding, progressKey, progress]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt allows a failed decode to be retried.
	useEffect(() => {
		if (!enabled || !needsDecoding || matchesProgress) return;
		let cancelled = false;
		decodeQuadratReveals(puzzle, progress).then(
			(reveals) => {
				if (cancelled) return;
				setFailedKey(null);
				setFrame((current) =>
					current?.progressKey === progressKey
						? current
						: { ...reveals, progressKey, progress },
				);
			},
			(error: unknown) => {
				if (cancelled) return;
				console.error("[quadrat] Could not decode progress", error);
				setFailedKey(progressKey);
			},
		);
		return () => {
			cancelled = true;
		};
	}, [
		enabled,
		needsDecoding,
		matchesProgress,
		progress,
		progressKey,
		puzzle,
		attempt,
	]);

	return {
		frame: enabled || initialFrame ? frame : null,
		hasError: enabled && failedKey === progressKey,
		retry,
	};
}
