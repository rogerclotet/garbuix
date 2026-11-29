import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { toast } from "sonner";
import { useBeforeAppReload } from "@/lib/app-reload";
import {
	createEmptyProgressState,
	mergeProgressStates,
} from "@/lib/puzzle-progress";
import type { PuzzleProgressState } from "@/lib/puzzle-types";
import { readQuadratSaves, writeQuadratSave } from "@/lib/quadrat-local";
import {
	applyQuadratEvent,
	getQuadratBonusGuessHashes,
	mergeQuadratProgress,
	type QuadratEvent,
} from "@/lib/quadrat-progress";
import { syncQuadratProgress } from "@/lib/quadrat-server-fns";
import type { QuadratPuzzlePublic } from "@/lib/quadrat-types";
import { useGuestProgressReport } from "@/lib/use-guest-progress-report";

const SYNC_INTERVAL_MS = 3000;

function createEmptyQuadratProgress(
	puzzle: QuadratPuzzlePublic,
): PuzzleProgressState {
	return createEmptyProgressState({
		id: puzzle.id,
		initialShuffledLetters: [],
	});
}

// Browser saves first, then the account when signed in. Guest saves join the
// account on the first sync after signing in.
export function useQuadratProgress({
	puzzle,
	initialProgress,
	userId,
}: {
	puzzle: QuadratPuzzlePublic;
	initialProgress: PuzzleProgressState | null;
	userId: string | null;
}) {
	const [progress, setProgress] = useState(
		() => initialProgress ?? createEmptyQuadratProgress(puzzle),
	);
	const current = useRef(progress);
	const [bonusGuessHashes, setBonusGuessHashes] =
		useState<ReadonlySet<string> | null>(null);
	const ready = bonusGuessHashes !== null;
	const [loadFailed, setLoadFailed] = useState(false);
	const [loadAttempt, retryLoad] = useReducer(
		(attempt: number) => attempt + 1,
		0,
	);
	const [syncFailed, setSyncFailed] = useState(false);
	// Whether today's latest moves have reached the account. Clues for an
	// account are only served once the server knows they were asked for.
	const [syncPending, setSyncPending] = useState(false);
	const pending = useRef(new Map<string, PuzzleProgressState>());
	const flushRef = useRef<() => void>(() => {});

	const persist = useCallback(
		(next: PuzzleProgressState) => {
			try {
				writeQuadratSave(userId, puzzle.dateKey, next);
			} catch (error) {
				// Full or blocked storage: the account still gets the progress.
				if (!(error instanceof DOMException)) throw error;
				toast.error("No s'ha pogut desar el progrés en aquest navegador.");
			}
		},
		[puzzle.dateKey, userId],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: loadAttempt lets the player retry.
	useEffect(() => {
		let cancelled = false;
		async function load() {
			const hashes = await getQuadratBonusGuessHashes(puzzle);
			if (cancelled) return;

			const own = readQuadratSaves(userId);
			const guest = userId ? readQuadratSaves(null) : {};
			for (const [date, saved] of Object.entries(guest))
				pending.current.set(date, saved);
			// The server validates past saves with their own boards.
			for (const [date, saved] of Object.entries(own))
				pending.current.set(
					date,
					mergeProgressStates(pending.current.get(date) ?? null, saved),
				);
			const local = pending.current.get(puzzle.dateKey);
			const merged = mergeQuadratProgress(
				initialProgress,
				local ?? initialProgress ?? createEmptyQuadratProgress(puzzle),
				hashes,
			);
			current.current = merged;
			setProgress(merged);
			if (local) {
				pending.current.set(puzzle.dateKey, merged);
				persist(merged);
			}
			setSyncPending(Boolean(userId && local));
			setLoadFailed(false);
			setBonusGuessHashes(hashes);
		}
		void load().catch((error: unknown) => {
			if (cancelled) return;
			console.error("[quadrat] Could not load progress", error);
			setLoadFailed(true);
		});
		return () => {
			cancelled = true;
		};
	}, [initialProgress, loadAttempt, persist, puzzle, userId]);

	useEffect(() => {
		if (!bonusGuessHashes || !userId) return;
		const hashes = bonusGuessHashes;
		let cancelled = false;
		let busy = false;
		let again = false;
		async function flush() {
			if (cancelled) return;
			if (busy) {
				again = true;
				return;
			}
			busy = true;
			try {
				for (const [dateKey, saved] of pending.current) {
					if (cancelled) return;
					const synced = await syncQuadratProgress({ data: saved });
					if (cancelled) return;
					const unchanged = pending.current.get(dateKey) === saved;
					if (unchanged) pending.current.delete(dateKey);
					if (dateKey === puzzle.dateKey) {
						const merged =
							unchanged || synced.completedAt
								? synced
								: mergeQuadratProgress(synced, current.current, hashes);
						current.current = merged;
						setProgress(merged);
						persist(merged);
					} else writeQuadratSave(userId, dateKey, synced);
				}
				setSyncFailed(false);
				setSyncPending(pending.current.has(puzzle.dateKey));
			} catch (error) {
				if (cancelled) return;
				// Offline or a server error: keep the moves and retry on the timer.
				console.warn("[quadrat] Progress sync failed", error);
				setSyncFailed(true);
			} finally {
				busy = false;
				if (again && !cancelled) {
					again = false;
					void flush();
				}
			}
		}
		flushRef.current = () => void flush();
		void flush();
		const timer = window.setInterval(flush, SYNC_INTERVAL_MS);
		window.addEventListener("online", flush);
		return () => {
			cancelled = true;
			flushRef.current = () => {};
			clearInterval(timer);
			window.removeEventListener("online", flush);
		};
	}, [bonusGuessHashes, persist, puzzle.dateKey, userId]);

	const dispatch = useCallback(
		(event: QuadratEvent) => {
			if (!ready) return;
			const next = applyQuadratEvent(puzzle, current.current, event);
			if (next === current.current) return;
			current.current = next;
			setProgress(next);
			persist(next);
			if (userId) {
				pending.current.set(puzzle.dateKey, next);
				setSyncPending(true);
				flushRef.current();
			}
			return next;
		},
		[persist, puzzle, ready, userId],
	);

	useBeforeAppReload(() => {
		if (!ready) throw new Error("Progress is still loading");
		for (const [dateKey, saved] of pending.current) {
			writeQuadratSave(userId, dateKey, saved);
		}
		writeQuadratSave(userId, puzzle.dateKey, current.current);
	});

	useGuestProgressReport({
		game: "quadrat",
		dateKey: puzzle.dateKey,
		progress,
		userId,
		ready,
	});

	return {
		progress,
		ready,
		dispatch,
		loadFailed,
		retryLoad,
		syncFailed,
		syncPending,
	};
}
