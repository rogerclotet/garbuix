import { captureException } from "@sentry/tanstackstart-react";
import { useServerFn } from "@tanstack/react-start";
import {
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import {
	getOrCreateAnonIdentity,
	getReportedAnonProgress,
	setReportedAnonProgress,
} from "@/lib/anon-identity";
import { rememberAnonParticipantId } from "@/lib/anon-participant-store";
import { useBeforeAppReload } from "@/lib/app-reload";
import { automaticAvatarColor } from "@/lib/avatar-color";
import { isLikelyNetworkError } from "@/lib/network-error";
import { buildHistoryEntry } from "@/lib/puzzle-helpers";
import {
	addAnonymousPeerClueWordIds,
	buildAnonymousImportPayload,
	clearAnonymousPeerClueWordIds,
	clearAnonymousProgress,
	getAccountPuzzleCache,
	getAnonymousPeerClueWordIds,
	getAnonymousProgress,
	getStaleAccountCachesWithEvents,
	hasImportedAnonymousData,
	markAnonymousDataImported,
	saveAccountPuzzleCache,
	saveAnonymousHistoryEntry,
	saveAnonymousProgress,
} from "@/lib/puzzle-local";
import {
	applyPuzzleEvent,
	applyPuzzleEventsChronologically,
	createEmptyProgressState,
	getCompatibleProgress,
	isSameProgressState,
	pickPreferredProgressState,
} from "@/lib/puzzle-progress";
import {
	getUserPuzzleProgress,
	importAnonymousProgress,
	syncUserPuzzleEvents,
} from "@/lib/puzzle-server-fns";
import type {
	DailyPuzzlePublic,
	PuzzleClientEvent,
	PuzzleProgressState,
} from "@/lib/puzzle-types";
import { useClueRequests } from "@/lib/use-clue-requests";
import { useGuestProgressReport } from "@/lib/use-guest-progress-report";
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";
import type { DailyData, DailySessionUser } from "./daily-types";

const SYNC_FAILURE_TOAST_ID = "daily-progress-sync-failure";
const SYNC_INITIAL_RETRY_DELAY_MS = 2_000;
const SYNC_MAX_RETRY_DELAY_MS = 30_000;
const PROGRESS_REVALIDATION_INTERVAL_MS = 30_000;

function hasMeaningfulProgress(progress: PuzzleProgressState) {
	return (
		progress.guessedWordIds.length > 0 ||
		progress.guessCount > 0 ||
		Boolean(progress.completedAt)
	);
}

// Reads everything this device already knows about the puzzle. localStorage is
// synchronous, so the caller can apply the result before the first paint
// instead of loading it behind a spinner. Returns the server's progress
// untouched when there is nothing stored (and during SSR, where the reads
// below resolve to null).
function readLocalProgressState(options: {
	activeUserId: string | null;
	emptyProgress: PuzzleProgressState;
	puzzle: DailyPuzzlePublic;
	serverProgress: PuzzleProgressState | null;
}) {
	const { activeUserId, emptyProgress, puzzle, serverProgress } = options;
	const compatibleServerProgress =
		getCompatibleProgress(serverProgress, puzzle) ?? null;

	if (!activeUserId) {
		return {
			baseProgress:
				getCompatibleProgress(getAnonymousProgress(puzzle.dateKey), puzzle) ??
				emptyProgress,
			queuedEvents: [] as PuzzleClientEvent[],
		};
	}

	const cached = getAccountPuzzleCache(activeUserId, puzzle.dateKey);
	if (cached?.puzzleId !== puzzle.id) {
		return {
			baseProgress: compatibleServerProgress ?? emptyProgress,
			queuedEvents: [] as PuzzleClientEvent[],
		};
	}

	const cachedQueuedEvents = cached.queuedEvents ?? [];
	const cachedBaseProgress =
		getCompatibleProgress(cached.baseProgress, puzzle) ?? null;

	return {
		baseProgress:
			pickPreferredProgressState(
				compatibleServerProgress,
				cachedBaseProgress,
			) ?? emptyProgress,
		queuedEvents: cachedQueuedEvents,
	};
}

type UseDailyProgressOptions = {
	activeUser: DailySessionUser;
	// Whether better-auth has answered for activeUser, rather than it being the
	// user the page was rendered for. See useActiveSessionUser.
	sessionConfirmed: boolean;
	deviceId: string;
	initialData: DailyData;
};

export function useDailyProgress({
	activeUser,
	sessionConfirmed,
	deviceId,
	initialData,
}: UseDailyProgressOptions) {
	const puzzle = initialData.puzzle;
	const totalWords = puzzle.wordSlots.length;
	const activeUserId = activeUser?.id ?? null;
	const syncEvents = useServerFn(syncUserPuzzleEvents);
	const fetchUserProgress = useServerFn(getUserPuzzleProgress);
	const importProgress = useServerFn(importAnonymousProgress);
	const emptyProgress = useMemo(
		() => createEmptyProgressState(puzzle),
		[puzzle],
	);

	const [baseProgress, setBaseProgress] = useState<PuzzleProgressState>(
		() =>
			(initialData.sessionUser?.id === activeUserId
				? getCompatibleProgress(initialData.progress, puzzle)
				: null) ?? emptyProgress,
	);
	const [queuedEvents, setQueuedEvents] = useState<PuzzleClientEvent[]>([]);
	// Flipped once this device's stored progress has been read, which only
	// happens in the browser: during SSR there is no localStorage to read.
	const [loadedIdentity, setLoadedIdentity] = useState<string | null>(null);
	const identity = JSON.stringify([puzzle.id, activeUserId]);
	const hasLoadedLocalState = loadedIdentity === identity;
	// Guests' friend clues, kept locally once the inbox delivers them. Signed-in
	// players get the same record server-side (peer_clue_word_ids).
	const [anonPeerClueCount, setAnonPeerClueCount] = useState(0);
	const { dateKey: clueRequestsDateKey, receivedClues } = useClueRequests();
	const [isOnline, setIsOnline] = useState(() =>
		typeof navigator === "undefined" ? true : navigator.onLine,
	);
	const [nextSyncRetryAt, setNextSyncRetryAt] = useState<number | null>(null);
	const importAttemptedRef = useRef<string | null>(null);
	const previousActiveUserIdRef = useRef<string | null>(activeUserId);
	const logoutTransitionRef = useRef(false);
	const syncFailureCountRef = useRef(0);
	const hasActiveSyncFailureToastRef = useRef(false);
	const syncedOrphanedDaysRef = useRef<Set<string>>(new Set());
	// Request ownership survives queue changes, but ends with this player/puzzle.
	// biome-ignore lint/correctness/useExhaustiveDependencies: each player/puzzle needs its own request lifetime.
	const scope = useMemo(
		() => ({ active: false, syncing: false, revision: 0 }),
		[activeUserId, puzzle.id],
	);
	const [syncRevision, wakeSync] = useReducer((value: number) => value + 1, 0);
	useIsomorphicLayoutEffect(() => {
		scope.active = true;
		return () => {
			scope.active = false;
		};
	}, [scope]);
	const lastReportedAnonRef = useRef<{
		dateKey: string | null;
		wordsFound: number;
		tryCount: number;
		clueCount: number;
		completedAt: string | null;
	}>({
		dateKey: null,
		wordsFound: 0,
		tryCount: 0,
		clueCount: 0,
		completedAt: null,
	});

	const derivedProgress = useMemo(
		() =>
			activeUserId
				? applyPuzzleEventsChronologically(
						baseProgress,
						queuedEvents,
						totalWords,
					)
				: baseProgress,
		[activeUserId, baseProgress, queuedEvents, totalWords],
	);

	const refreshProgressFromServer = useCallback(async () => {
		if (!activeUserId || !navigator.onLine || scope.syncing) return;
		const revision = ++scope.revision;
		try {
			const progress = await fetchUserProgress({
				data: { puzzleId: puzzle.id },
			});
			if (!scope.active || scope.syncing || revision !== scope.revision) return;
			const latestProgress =
				getCompatibleProgress(progress, puzzle) ?? emptyProgress;
			setBaseProgress((current) => {
				const next =
					pickPreferredProgressState(current, latestProgress) ?? latestProgress;
				return isSameProgressState(current, next) &&
					current.lastSyncedAt === next.lastSyncedAt
					? current
					: next;
			});
		} catch {
			// Keep the local base and its outbox intact when a read fails.
		}
	}, [activeUserId, emptyProgress, fetchUserProgress, puzzle, scope]);

	// Read this player's local progress before paint. Network reconciliation runs
	// in the background while new moves are replayed from the persistent outbox.
	useIsomorphicLayoutEffect(() => {
		const previousActiveUserId = previousActiveUserIdRef.current;
		previousActiveUserIdRef.current = activeUserId;
		const loggedOut = previousActiveUserId !== null && activeUserId === null;

		if (loggedOut) {
			logoutTransitionRef.current = true;
			clearAnonymousProgress(puzzle.dateKey);
			clearAnonymousPeerClueWordIds(puzzle.dateKey);
			setAnonPeerClueCount(0);
			lastReportedAnonRef.current = {
				dateKey: puzzle.dateKey,
				wordsFound: 0,
				tryCount: 0,
				clueCount: 0,
				completedAt: null,
			};
			setReportedAnonProgress(puzzle.dateKey, {
				wordsFound: 0,
				tryCount: 0,
				clueCount: 0,
				completedAt: null,
			});
			setBaseProgress(emptyProgress);
			setQueuedEvents([]);
			setLoadedIdentity(identity);
			return;
		}

		const localState = readLocalProgressState({
			activeUserId,
			emptyProgress,
			puzzle,
			serverProgress:
				initialData.sessionUser?.id === activeUserId
					? initialData.progress
					: null,
		});

		setBaseProgress((current) =>
			isSameProgressState(current, localState.baseProgress) &&
			current.lastSyncedAt === localState.baseProgress.lastSyncedAt
				? current
				: localState.baseProgress,
		);
		setQueuedEvents((current) =>
			current.length === 0 && localState.queuedEvents.length === 0
				? current
				: localState.queuedEvents,
		);
		setAnonPeerClueCount(
			activeUserId ? 0 : getAnonymousPeerClueWordIds(puzzle.dateKey).length,
		);
		setLoadedIdentity(identity);
	}, [
		activeUserId,
		emptyProgress,
		initialData.progress,
		initialData.sessionUser?.id,
		puzzle,
		identity,
	]);

	// Reconciles the optimistically applied local state with the account's
	// server-side progress, which another device may have moved on since.
	useEffect(() => {
		if (!activeUserId) {
			return;
		}

		let cancelled = false;

		const syncWithServer = async () => {
			// Importing for an unconfirmed user would ask the server to merge into
			// an account it may no longer have a session for.
			if (
				sessionConfirmed &&
				!hasImportedAnonymousData(activeUserId) &&
				importAttemptedRef.current !== activeUserId
			) {
				importAttemptedRef.current = activeUserId;
				const payload = buildAnonymousImportPayload();
				const hasLocalProgress =
					payload.historyEntries.length > 0 ||
					Object.keys(payload.activeProgressByDate).length > 0;

				try {
					const result = await importProgress({
						data: {
							deviceId,
							payload,
						},
					});
					if (result) {
						markAnonymousDataImported(activeUserId);
						if (hasLocalProgress) {
							toast.success("S'han sincronitzat els resultats locals");
						}
					}
				} catch (error) {
					captureException(error);
					console.error("Failed to import anonymous progress", error);
				}
			}
			if (!cancelled) {
				await refreshProgressFromServer();
			}
		};

		void syncWithServer();

		return () => {
			cancelled = true;
		};
	}, [
		activeUserId,
		sessionConfirmed,
		deviceId,
		importProgress,
		refreshProgressFromServer,
	]);

	useEffect(() => {
		if (!activeUserId) return;
		const refresh = () => {
			if (document.visibilityState === "hidden" || !navigator.onLine) return;
			void refreshProgressFromServer();
		};
		const suspend = () => {
			// Invalidate older reads without hiding the locally hydrated board.
			scope.revision += 1;
		};
		const resume = () => {
			suspend();
			refresh();
		};
		window.addEventListener("pagehide", suspend);
		window.addEventListener("focus", resume);
		window.addEventListener("pageshow", resume);
		window.addEventListener("online", resume);
		document.addEventListener("visibilitychange", resume);
		const timer = window.setInterval(
			refresh,
			PROGRESS_REVALIDATION_INTERVAL_MS,
		);
		return () => {
			window.clearInterval(timer);
			window.removeEventListener("pagehide", suspend);
			window.removeEventListener("focus", resume);
			window.removeEventListener("pageshow", resume);
			window.removeEventListener("online", resume);
			document.removeEventListener("visibilitychange", resume);
		};
	}, [activeUserId, refreshProgressFromServer, scope]);

	// Keep newly dispatched moves available to a reload checkpoint even before
	// React commits them. Server acknowledgments may be replayed safely from the
	// stored outbox, so a checkpoint never needs to wait for the network.
	const checkpointState = useRef({ baseProgress, queuedEvents });
	useIsomorphicLayoutEffect(() => {
		checkpointState.current = { baseProgress, queuedEvents };
	}, [baseProgress, queuedEvents]);

	const persistProgress = useCallback(
		(snapshot = { baseProgress, queuedEvents }) => {
			// Writing before the local read would overwrite the stored progress with
			// the placeholder the first render started from.
			if (!hasLoadedLocalState) return;
			if (activeUserId) {
				saveAccountPuzzleCache(activeUserId, puzzle.dateKey, {
					puzzleId: puzzle.id,
					totalWords,
					...snapshot,
				});
				return;
			}
			if (logoutTransitionRef.current) {
				if (hasMeaningfulProgress(snapshot.baseProgress)) return;
				logoutTransitionRef.current = false;
			}
			saveAnonymousProgress(puzzle.dateKey, snapshot.baseProgress);
			saveAnonymousHistoryEntry(
				buildHistoryEntry(puzzle, snapshot.baseProgress, anonPeerClueCount),
			);
		},
		[
			activeUserId,
			anonPeerClueCount,
			baseProgress,
			hasLoadedLocalState,
			puzzle,
			queuedEvents,
			totalWords,
		],
	);

	useEffect(() => {
		if (activeUserId || !hasLoadedLocalState || logoutTransitionRef.current)
			return;
		if (clueRequestsDateKey !== puzzle.dateKey) return;
		const merged = addAnonymousPeerClueWordIds(
			puzzle.dateKey,
			Object.keys(receivedClues).map(Number),
		);
		setAnonPeerClueCount(merged.length);
	}, [
		activeUserId,
		clueRequestsDateKey,
		hasLoadedLocalState,
		puzzle.dateKey,
		receivedClues,
	]);

	useEffect(() => persistProgress(), [persistProgress]);
	useBeforeAppReload(() => {
		if (!hasLoadedLocalState) throw new Error("Progress is still loading");
		persistProgress(checkpointState.current);
	});

	useEffect(() => {
		if (typeof window === "undefined") return;

		const onOnline = () => setIsOnline(true);
		const onOffline = () => setIsOnline(false);
		window.addEventListener("online", onOnline);
		window.addEventListener("offline", onOffline);

		return () => {
			window.removeEventListener("online", onOnline);
			window.removeEventListener("offline", onOffline);
		};
	}, []);

	useEffect(() => {
		if (activeUserId || !hasActiveSyncFailureToastRef.current) {
			return;
		}

		hasActiveSyncFailureToastRef.current = false;
		syncFailureCountRef.current = 0;
		setNextSyncRetryAt(null);
		toast.dismiss(SYNC_FAILURE_TOAST_ID);
	}, [activeUserId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: syncRevision wakes the outbox after an in-flight batch settles.
	useEffect(() => {
		if (
			!activeUserId ||
			!hasLoadedLocalState ||
			queuedEvents.length === 0 ||
			!isOnline ||
			scope.syncing
		) {
			return;
		}

		if (nextSyncRetryAt && nextSyncRetryAt > Date.now()) {
			const retryTimer = window.setTimeout(() => {
				setNextSyncRetryAt(null);
			}, nextSyncRetryAt - Date.now());

			return () => {
				window.clearTimeout(retryTimer);
			};
		}

		const pendingEvents = [...queuedEvents];
		scope.syncing = true;
		scope.revision += 1;
		void syncEvents({
			data: {
				puzzleId: puzzle.id,
				deviceId,
				events: pendingEvents,
			},
		})
			.then((result) => {
				if (!scope.active) return;
				if (hasActiveSyncFailureToastRef.current) {
					hasActiveSyncFailureToastRef.current = false;
					toast.dismiss(SYNC_FAILURE_TOAST_ID);
					toast.success("S'ha recuperat la sincronitzacio del progrés.");
				}
				syncFailureCountRef.current = 0;
				setNextSyncRetryAt(null);
				const replayedServerProgress = applyPuzzleEventsChronologically(
					result.progress,
					pendingEvents,
					totalWords,
				);
				const shouldDropRedundantEvents =
					result.ackedEventIds.length === 0 &&
					isSameProgressState(result.progress, replayedServerProgress);
				const eventIdsToClear = new Set(
					shouldDropRedundantEvents
						? pendingEvents.map((event) => event.id)
						: result.ackedEventIds,
				);
				// A rejected batch must not spin in a tight retry loop.
				if (eventIdsToClear.size === 0) {
					setNextSyncRetryAt(Date.now() + SYNC_MAX_RETRY_DELAY_MS);
				}
				setBaseProgress(result.progress);
				setQueuedEvents((previous) =>
					previous.filter((event) => !eventIdsToClear.has(event.id)),
				);
			})
			.catch((error) => {
				if (!scope.active) return;
				// Report the first failure, not every retry during an outage.
				if (syncFailureCountRef.current === 0 && navigator.onLine) {
					captureException(error);
				}
				console.error("Failed to sync puzzle events", error);
				const failureCount = syncFailureCountRef.current + 1;
				const retryDelayMs = Math.min(
					SYNC_INITIAL_RETRY_DELAY_MS * 2 ** (failureCount - 1),
					SYNC_MAX_RETRY_DELAY_MS,
				);
				const isNetworkError = isLikelyNetworkError(error);

				syncFailureCountRef.current = failureCount;
				setNextSyncRetryAt(Date.now() + retryDelayMs);
				if (failureCount >= 3 && !isNetworkError) {
					console.warn(
						`[sync] ${pendingEvents.length} pending event(s) not reaching server after ${failureCount} attempt(s)`,
					);
				}
				if (isNetworkError) {
					if (hasActiveSyncFailureToastRef.current) {
						hasActiveSyncFailureToastRef.current = false;
						toast.dismiss(SYNC_FAILURE_TOAST_ID);
					}
					return;
				}

				hasActiveSyncFailureToastRef.current = true;
				toast.error(
					"No s'ha pogut sincronitzar el teu progrés. El guardarem al dispositiu i ho tornarem a provar automàticament.",
					{
						duration: Number.POSITIVE_INFINITY,
						id: SYNC_FAILURE_TOAST_ID,
					},
				);
			})
			.finally(() => {
				scope.syncing = false;
				scope.revision += 1;
				if (scope.active) wakeSync();
			});
	}, [
		activeUserId,
		deviceId,
		isOnline,
		nextSyncRetryAt,
		hasLoadedLocalState,
		scope,
		syncRevision,
		puzzle.id,
		queuedEvents,
		syncEvents,
		totalWords,
	]);

	useEffect(() => {
		if (!activeUserId || !isOnline) return;

		const staleCaches = getStaleAccountCachesWithEvents(
			activeUserId,
			puzzle.dateKey,
		);
		if (staleCaches.length === 0) return;

		for (const { dateKey, cache } of staleCaches) {
			const cacheKey = `${activeUserId}:${dateKey}`;
			if (syncedOrphanedDaysRef.current.has(cacheKey)) continue;
			syncedOrphanedDaysRef.current.add(cacheKey);

			void syncEvents({
				data: {
					puzzleId: cache.puzzleId,
					deviceId,
					events: cache.queuedEvents ?? [],
				},
			})
				.then((result) => {
					const latestCache = getAccountPuzzleCache(activeUserId, dateKey);
					if (latestCache?.puzzleId !== cache.puzzleId) return;
					const remainingEvents = latestCache.queuedEvents.filter(
						(event) => !result.ackedEventIds.includes(event.id),
					);
					saveAccountPuzzleCache(activeUserId, dateKey, {
						...latestCache,
						baseProgress: result.progress,
						queuedEvents: remainingEvents,
					});
				})
				.catch((error) => {
					captureException(error);
					console.error(
						"Failed to sync stale puzzle events for",
						dateKey,
						error,
					);
					syncedOrphanedDaysRef.current.delete(cacheKey);
				});
		}
	}, [activeUserId, deviceId, isOnline, puzzle.dateKey, syncEvents]);

	useEffect(() => {
		if (!hasLoadedLocalState) return;
		if (activeUserId) {
			lastReportedAnonRef.current = {
				dateKey: null,
				wordsFound: 0,
				tryCount: 0,
				clueCount: 0,
				completedAt: null,
			};
			return;
		}
		if (typeof window === "undefined") return;

		if (logoutTransitionRef.current) {
			if (
				derivedProgress.guessedWordIds.length > 0 ||
				derivedProgress.guessCount > 0 ||
				derivedProgress.completedAt
			) {
				return;
			}
			logoutTransitionRef.current = false;
		}

		if (lastReportedAnonRef.current.dateKey !== puzzle.dateKey) {
			const stored = getReportedAnonProgress(puzzle.dateKey);
			lastReportedAnonRef.current = {
				dateKey: puzzle.dateKey,
				wordsFound: stored.wordsFound,
				tryCount: stored.tryCount,
				clueCount: stored.clueCount,
				completedAt: stored.completedAt,
			};
		}

		const wordsFound = derivedProgress.guessedWordIds.length;
		const completedAt = derivedProgress.completedAt ?? null;
		// The server adds friend clues from the guest's inbox, so only free clues
		// are sent; the total still decides whether there is anything to report.
		const freeClueCount = derivedProgress.hintsUsed;
		const clueCount = freeClueCount + anonPeerClueCount;
		const tryCount = derivedProgress.guessCount;
		const prev = lastReportedAnonRef.current;
		// Words, clues and tries all feed the score (see scoreFor), so a guess
		// that matches nothing still has to be reported: it moves the player down
		// the tie-break even though the board hasn't changed.
		if (
			wordsFound === prev.wordsFound &&
			tryCount === prev.tryCount &&
			clueCount === prev.clueCount &&
			completedAt === prev.completedAt
		) {
			return;
		}

		const identity = getOrCreateAnonIdentity();
		const previousWordsFound = prev.wordsFound;
		const previousCompletedAt = prev.completedAt;
		lastReportedAnonRef.current = {
			dateKey: puzzle.dateKey,
			wordsFound,
			tryCount,
			clueCount,
			completedAt,
		};
		setReportedAnonProgress(puzzle.dateKey, {
			wordsFound,
			tryCount,
			clueCount,
			completedAt,
		});

		void fetch(`/api/leaderboard/${puzzle.dateKey}/anon`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				name: identity.name,
				avatarColor:
					identity.avatarColor ?? automaticAvatarColor(identity.deviceId),
				wordsFound,
				clueCount: freeClueCount,
				tryCount,
				completedAt,
				previousWordsFound,
				previousCompletedAt,
			}),
		})
			.then(async (response) => {
				if (!response.ok) return;
				// The server owns the guest identity now, so this is how the client
				// learns which row on the board is its own.
				const body = (await response.json()) as { participantId?: string };
				rememberAnonParticipantId(body.participantId);
			})
			.catch(() => {
				// non-fatal: leaderboard reporting can quietly fail
			});
	}, [
		activeUserId,
		anonPeerClueCount,
		hasLoadedLocalState,
		derivedProgress.guessedWordIds.length,
		derivedProgress.completedAt,
		derivedProgress.hintsUsed,
		derivedProgress.guessCount,
		puzzle.dateKey,
	]);

	const applyLocalEvent = (event: PuzzleClientEvent) => {
		if (!scope.active || !hasLoadedLocalState) return;
		if (activeUser) {
			checkpointState.current = {
				...checkpointState.current,
				queuedEvents: [...checkpointState.current.queuedEvents, event],
			};
			setQueuedEvents((previous) => [...previous, event]);
			return;
		}

		checkpointState.current = {
			...checkpointState.current,
			baseProgress: applyPuzzleEvent(
				checkpointState.current.baseProgress,
				event,
				totalWords,
			),
		};
		setBaseProgress((previous) =>
			applyPuzzleEvent(previous, event, totalWords),
		);
	};

	useGuestProgressReport({
		game: "regular",
		dateKey: puzzle.dateKey,
		progress: derivedProgress,
		userId: activeUserId,
		ready: hasLoadedLocalState,
	});

	return {
		applyLocalEvent,
		derivedProgress,
		pendingEventCount: queuedEvents.length,
		isReady: hasLoadedLocalState,
	};
}
