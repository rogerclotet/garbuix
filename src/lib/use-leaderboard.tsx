import {
	createContext,
	type PropsWithChildren,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	LEADERBOARD_REFRESH_PARAM,
	type LeaderboardEntry,
	type LeaderboardSnapshot,
	type LeaderboardStreamMessage,
	leaderboardSnapshotSchema,
	leaderboardStreamMessageSchema,
	sortLeaderboardEntries,
} from "@/lib/leaderboard-types";
import { whilePageActive } from "@/lib/while-page-active";

type LeaderboardStatus = "idle" | "connecting" | "open" | "error" | "closed";

type LeaderboardContextValue = {
	dateKey: string | null;
	entries: LeaderboardEntry[];
	status: LeaderboardStatus;
	revision: number;
	localParticipantId: string | null;
	subscribe(listener: (event: LeaderboardStreamMessage) => void): () => void;
	refresh(): void;
};

const LeaderboardContext = createContext<LeaderboardContextValue | null>(null);

export type LeaderboardProviderProps = PropsWithChildren<{
	dateKey: string | null;
	localParticipantId: string | null;
	initialSnapshot?: LeaderboardSnapshot | null;
	enabled?: boolean;
}>;

const sortEntries = sortLeaderboardEntries;

function applyEntry(
	entries: LeaderboardEntry[],
	incoming: LeaderboardEntry,
): LeaderboardEntry[] {
	const filtered = entries.filter(
		(entry) => entry.participantId !== incoming.participantId,
	);
	filtered.push(incoming);
	return sortEntries(filtered);
}

export function LeaderboardProvider({
	dateKey,
	localParticipantId,
	initialSnapshot,
	enabled = true,
	children,
}: LeaderboardProviderProps) {
	const [entries, setEntries] = useState<LeaderboardEntry[]>(
		initialSnapshot ? sortEntries(initialSnapshot.entries) : [],
	);
	const [status, setStatus] = useState<LeaderboardStatus>("idle");
	const [revision, setRevision] = useState(0);
	// Bumping this token tears down and reopens the EventSource, which re-pulls a
	// fresh snapshot from the server when a leaderboard view opens.
	const [refreshToken, setRefreshToken] = useState(0);
	const listenersRef = useRef<Set<(event: LeaderboardStreamMessage) => void>>(
		new Set(),
	);

	// refreshToken is intentionally in the dependency list: bumping it reconnects
	// the stream even though it isn't read inside the effect body.
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above
	useEffect(() => {
		if (!enabled || !dateKey || typeof window === "undefined") {
			return;
		}

		// Resume from a snapshot instead of replaying buffered activity.
		return whilePageActive(() => {
			setStatus("connecting");
			const source = new EventSource(
				`/api/leaderboard/${dateKey}/stream?${LEADERBOARD_REFRESH_PARAM}=1`,
			);

			const handleSnapshot = (event: MessageEvent) => {
				try {
					const snapshot = leaderboardSnapshotSchema.parse(
						JSON.parse(event.data),
					);
					setEntries(sortEntries(snapshot.entries));
					setStatus("open");
				} catch {
					// ignore
				}
			};

			const handleUpdate = (event: MessageEvent) => {
				try {
					const payload = leaderboardStreamMessageSchema.parse(
						JSON.parse(event.data),
					);
					if (payload.type === "refresh") {
						source.close();
						setEntries([]);
						setStatus("connecting");
						setRevision((current) => current + 1);
						setRefreshToken((token) => token + 1);
					} else {
						setEntries((current) => applyEntry(current, payload.entry));
					}
					for (const listener of listenersRef.current) {
						listener(payload);
					}
				} catch {
					// ignore
				}
			};

			source.addEventListener("snapshot", handleSnapshot);
			source.addEventListener("update", handleUpdate);
			source.onerror = () => setStatus("error");

			return () => {
				source.removeEventListener("snapshot", handleSnapshot);
				source.removeEventListener("update", handleUpdate);
				source.close();
				setStatus("closed");
			};
		});
	}, [dateKey, enabled, refreshToken]);

	const subscribe = useCallback(
		(listener: (event: LeaderboardStreamMessage) => void) => {
			listenersRef.current.add(listener);
			return () => {
				listenersRef.current.delete(listener);
			};
		},
		[],
	);

	const refresh = useCallback(() => {
		setRevision((current) => current + 1);
		setRefreshToken((token) => token + 1);
	}, []);

	const value = useMemo<LeaderboardContextValue>(
		() => ({
			dateKey,
			entries,
			status,
			revision,
			localParticipantId,
			subscribe,
			refresh,
		}),
		[
			dateKey,
			entries,
			status,
			revision,
			localParticipantId,
			subscribe,
			refresh,
		],
	);

	return (
		<LeaderboardContext.Provider value={value}>
			{children}
		</LeaderboardContext.Provider>
	);
}

export function useLeaderboard(): LeaderboardContextValue {
	const ctx = useContext(LeaderboardContext);
	if (!ctx) {
		return {
			dateKey: null,
			entries: [],
			status: "idle",
			revision: 0,
			localParticipantId: null,
			subscribe: () => () => {},
			refresh: () => {},
		};
	}
	return ctx;
}
