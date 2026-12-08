import { useEffect, useReducer, useState } from "react";
import { decodeCrosswordReveals, type PuzzleFrame } from "@/lib/puzzle-frame";
import type {
	DailyPuzzlePublic,
	PuzzleProgressState,
} from "@/lib/puzzle-types";
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";

type CrosswordFrame = PuzzleFrame<
	Awaited<ReturnType<typeof decodeCrosswordReveals>>
>;

type DecodedProgress = CrosswordFrame & {
	identity: string;
	progressKey: string;
};

// Publish progress and its decrypted letters together. While decoding an update,
// keep the previous complete frame, including its counters and word list.
export function useDecodedProgress({
	puzzle,
	progress,
	userId,
	enabled,
	initialFrame,
}: {
	puzzle: DailyPuzzlePublic;
	progress: PuzzleProgressState;
	userId: string | null;
	enabled: boolean;
	initialFrame?: CrosswordFrame | null;
}) {
	const identity = JSON.stringify([puzzle.id, userId]);
	const progressKey = JSON.stringify(progress);
	const [decoded, setDecoded] = useState<DecodedProgress | null>(() =>
		initialFrame
			? {
					...initialFrame,
					identity,
					progressKey: JSON.stringify(initialFrame.progress),
				}
			: null,
	);
	const [failure, setFailure] = useState<{
		identity: string;
		progressKey: string;
	} | null>(null);
	const [attempt, retry] = useReducer((value: number) => value + 1, 0);
	const needsDecoding =
		progress.guessedWordIds.length > 0 || progress.hintedCells.length > 0;
	const matchesProgress =
		decoded?.identity === identity && decoded.progressKey === progressKey;

	useIsomorphicLayoutEffect(() => {
		if (!enabled) {
			if (!initialFrame) setDecoded(null);
		} else if (!needsDecoding) {
			setDecoded((current) =>
				current?.identity === identity && current.progressKey === progressKey
					? current
					: { identity, progressKey, progress, answers: {}, hints: {} },
			);
		}
	}, [enabled, initialFrame, needsDecoding, identity, progressKey, progress]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt allows a failed decode to be retried.
	useEffect(() => {
		if (!enabled || !needsDecoding || matchesProgress) return;
		let cancelled = false;
		void decodeCrosswordReveals(puzzle, progress)
			.then((reveals) => {
				if (cancelled) return;
				setFailure(null);
				setDecoded((current) =>
					current?.identity === identity && current.progressKey === progressKey
						? current
						: { ...reveals, identity, progressKey, progress },
				);
			})
			.catch(() => {
				if (!cancelled) {
					setFailure({ identity, progressKey });
				}
			});
		return () => {
			cancelled = true;
		};
	}, [
		enabled,
		needsDecoding,
		matchesProgress,
		identity,
		progressKey,
		progress,
		puzzle,
		attempt,
	]);

	return {
		snapshot:
			(enabled || initialFrame) && decoded?.identity === identity
				? decoded
				: null,
		hasError:
			enabled &&
			failure?.identity === identity &&
			failure.progressKey === progressKey,
		retry,
	};
}
