import { captureException } from "@sentry/tanstackstart-react";
import { getRouteApi } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Heart } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ModeratedLeaderboard } from "@/components/leaderboard/moderated-leaderboard";
import { type PuzzleBoard, PuzzleGrid } from "@/components/puzzle/puzzle-grid";
import { PuzzleTitle } from "@/components/puzzle-title";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
	type LeaderboardEntry,
	type LeaderboardSnapshot,
	leaderboardSnapshotSchema,
} from "@/lib/leaderboard-types";
import { formatPuzzleDate } from "@/lib/puzzle-dates";
import {
	buildAnonymousImportPayload,
	getDeviceId,
	getSortedAnonymousHistoryEntries,
	hasImportedAnonymousData,
	markAnonymousDataImported,
} from "@/lib/puzzle-local";
import {
	getHistoryPageData,
	getMoreHistoryEntries,
	importAnonymousProgress,
} from "@/lib/puzzle-server-fns";
import { calculateHistoryStats } from "@/lib/puzzle-streaks";
import {
	type DailyPuzzlePreview,
	HISTORY_PAGE_SIZE,
	type HistoryStats,
	type HistorySummaryEntry,
} from "@/lib/puzzle-types";
import { useActiveSessionUser } from "@/lib/use-active-session-user";
import { useLeaderboard } from "@/lib/use-leaderboard";

const rootRoute = getRouteApi("__root__");

type AccountHistoryPage = {
	entries: HistorySummaryEntry[];
	hasMore: boolean;
	stats: HistoryStats;
};

type HistoryData = {
	accountHistory: AccountHistoryPage | null;
	// Null when the previous day has no stored puzzle: the server reads puzzles
	// rather than generating them for a date named in a request, so a day nobody
	// played simply has no panel to show.
	yesterdayPuzzle: {
		dateKey: string;
		preview: DailyPuzzlePreview;
	} | null;
};

const EMPTY_STATS: HistoryStats = {
	totalDays: 0,
	completedDays: 0,
	currentStreak: 0,
	bestStreak: 0,
	avgGuesses: 0,
	cluesGiven: 0,
};

export function History({ initialData }: { initialData: HistoryData }) {
	const yesterdayPuzzle = initialData.yesterdayPuzzle;
	const rootData = rootRoute.useLoaderData();
	const { activeUser, sessionConfirmed } = useActiveSessionUser(
		rootData.sessionUser,
	);
	const { revision } = useLeaderboard();
	const [board, setBoard] = useState<{
		revision: number;
		snapshot: LeaderboardSnapshot;
	}>();
	const previousDateKey = yesterdayPuzzle?.dateKey;
	const yesterdayLeaderboard =
		board?.revision === revision && board.snapshot.dateKey === previousDateKey
			? board.snapshot
			: undefined;

	// Standings come from the network, outside the cached offline puzzle history.
	useEffect(() => {
		if (!previousDateKey) return;
		const controller = new AbortController();
		fetch(`/api/leaderboard/${previousDateKey}`, {
			cache: "no-store",
			signal: controller.signal,
		})
			.then(async (response) => {
				if (!response.ok) return;
				const snapshot = leaderboardSnapshotSchema.parse(await response.json());
				if (!controller.signal.aborted) setBoard({ revision, snapshot });
			})
			.catch(() => {});
		return () => controller.abort();
	}, [previousDateKey, revision]);
	const fetchHistory = useServerFn(getHistoryPageData);
	const fetchMoreHistory = useServerFn(getMoreHistoryEntries);
	const importProgress = useServerFn(importAnonymousProgress);
	const deviceId = useMemo(() => getDeviceId(), []);
	const importAttemptedRef = useRef<string | null>(null);
	const [accountHistory, setAccountHistory] =
		useState<AccountHistoryPage | null>(initialData.accountHistory);
	const [anonymousHistory, setAnonymousHistory] = useState<
		HistorySummaryEntry[]
	>([]);
	// How many anonymous (localStorage) entries are currently revealed. Account
	// pagination is server-driven, so it only tracks accountHistory length.
	const [anonymousVisibleCount, setAnonymousVisibleCount] =
		useState(HISTORY_PAGE_SIZE);
	const [isLoadingMore, setIsLoadingMore] = useState(false);

	useEffect(() => {
		setAnonymousHistory(getSortedAnonymousHistoryEntries());
	}, []);

	useEffect(() => {
		let cancelled = false;

		const loadHistory = async () => {
			if (!activeUser) {
				if (!cancelled) {
					setAccountHistory(null);
				}
				return;
			}

			// Importing for an unconfirmed user would ask the server to merge into
			// an account it may no longer have a session for.
			if (
				sessionConfirmed &&
				!hasImportedAnonymousData(activeUser.id) &&
				importAttemptedRef.current !== activeUser.id
			) {
				importAttemptedRef.current = activeUser.id;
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
						markAnonymousDataImported(activeUser.id);
						if (hasLocalProgress) {
							toast.success("S'han sincronitzat els resultats locals");
						}
					}
				} catch (error) {
					captureException(error);
					console.error("Failed to import anonymous history", error);
				}
			}

			try {
				const data = await fetchHistory();
				if (!cancelled) {
					setAccountHistory(data.accountHistory);
				}
			} catch (error) {
				captureException(error);
				console.error("Failed to load account history", error);
			}
		};

		void loadHistory();

		return () => {
			cancelled = true;
		};
	}, [activeUser, sessionConfirmed, deviceId, fetchHistory, importProgress]);

	const entries = activeUser
		? (accountHistory?.entries ?? [])
		: anonymousHistory.slice(0, anonymousVisibleCount);

	const hasMore = activeUser
		? (accountHistory?.hasMore ?? false)
		: anonymousVisibleCount < anonymousHistory.length;

	// Account stats come precomputed from the server over the full history;
	// anonymous stats are derived locally from the complete localStorage set.
	const anonymousStats = useMemo(
		() => calculateHistoryStats(anonymousHistory),
		[anonymousHistory],
	);
	const stats = activeUser
		? (accountHistory?.stats ?? EMPTY_STATS)
		: anonymousStats;

	const handleLoadMore = async () => {
		if (isLoadingMore) {
			return;
		}

		if (!activeUser) {
			setAnonymousVisibleCount((count) => count + HISTORY_PAGE_SIZE);
			return;
		}

		setIsLoadingMore(true);
		try {
			const page = await fetchMoreHistory({
				data: { offset: accountHistory?.entries.length ?? 0 },
			});
			setAccountHistory((current) =>
				current
					? {
							...current,
							entries: [...current.entries, ...page.entries],
							hasMore: page.hasMore,
						}
					: current,
			);
		} catch (error) {
			captureException(error);
			console.error("Failed to load more history", error);
			toast.error("No s'han pogut carregar més resultats");
		} finally {
			setIsLoadingMore(false);
		}
	};

	return (
		<HistoryView
			entries={entries}
			stats={stats}
			yesterdayPuzzle={yesterdayPuzzle}
			yesterdayLeaderboard={yesterdayLeaderboard}
			hasMore={hasMore}
			isLoadingMore={isLoadingMore}
			onLoadMore={handleLoadMore}
		/>
	);
}

export function HistoryView({
	entries,
	stats,
	yesterdayPuzzle,
	yesterdayLeaderboard,
	hasMore,
	isLoadingMore,
	onLoadMore,
	mini = false,
	mode = "regular",
}: {
	entries: HistorySummaryEntry[];
	stats: HistoryStats;
	// Games without a crossword draw their own solution.
	yesterdayPuzzle:
		| HistoryData["yesterdayPuzzle"]
		| { dateKey: string; solution: ReactNode };
	yesterdayLeaderboard?: LeaderboardSnapshot;
	hasMore: boolean;
	isLoadingMore: boolean;
	onLoadMore: () => void;
	mini?: boolean;
	mode?: "regular" | "syllables" | "quadrat";
}) {
	const statCards = [
		{
			label: "Dies jugats",
			value: stats.totalDays,
		},
		{
			label: "Dies completats",
			value: stats.completedDays,
		},
		{
			label: "Pistes donades",
			value: (
				<span className="flex items-center justify-between gap-1">
					{stats.cluesGiven}
					{stats.clueLikesReceived !== undefined && (
						<span
							className="inline-flex items-center gap-1 text-sm text-muted-foreground"
							title="Pistes agraïdes"
						>
							<Heart
								aria-hidden
								className="size-4 fill-current text-rose-500"
							/>
							<span className="sr-only">Pistes agraïdes: </span>
							{stats.clueLikesReceived}
						</span>
					)}
				</span>
			),
			hidden: mini || mode !== "regular",
		},
		{
			label: "Ratxa actual",
			value: stats.currentStreak,
		},
		{
			label: "Millor ratxa",
			value: stats.bestStreak,
		},
		{
			label: "Mitjana intents",
			value: stats.avgGuesses.toFixed(1),
		},
	];

	return (
		<div className="min-h-screen px-3 sm:px-4 lg:px-8 pt-4 sm:pt-6 lg:pt-8 pb-16">
			<div className="max-w-5xl mx-auto space-y-6">
				<p className="text-sm text-muted-foreground font-ui">
					{mode === "quadrat"
						? "El teu progrés a Garbuix quadrat, amb les seves pròpies estadístiques."
						: mode === "syllables"
							? "El teu progrés a Garbuix síl·labes, amb les seves pròpies estadístiques."
							: mini
								? "El teu progrés a Garbuixmini, amb les seves pròpies estadístiques."
								: "Consulta els resultats dels dies passats i el teu progrés."}
				</p>

				<div className="grid gap-6 lg:grid-cols-2">
					<div className="order-2 lg:order-1 space-y-6">
						{stats.totalDays === 0 ? (
							<div className="space-y-2">
								<h3 className="text-base font-semibold">
									Encara no hi ha historial
								</h3>
								<p className="text-sm text-muted-foreground font-ui">
									Quan hagis jugat algun dia anterior, aquí veuràs les teves
									estadístiques.
								</p>
							</div>
						) : (
							<>
								<div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
									{statCards
										.filter((stat) => !stat.hidden)
										.map((stat) => (
											<div
												key={stat.label}
												className="flex min-h-24 flex-col rounded-xl bg-muted/50 px-3 py-3 sm:min-h-28 sm:px-4 sm:py-4"
											>
												<span className="text-xs text-muted-foreground font-medium leading-tight font-ui sm:text-sm">
													{stat.label}
												</span>
												<div className="mt-auto pt-2 text-2xl leading-none font-bold tabular-nums sm:text-3xl">
													{stat.value}
												</div>
											</div>
										))}
								</div>

								<div className="space-y-4">
									<h3 className="text-base font-semibold">Resultats recents</h3>
									<div className="space-y-4">
										{entries.map((entry) => {
											const dateLabel = formatPuzzleDate(entry.dateKey);
											const progressLabel = `${entry.guessedWords} / ${entry.totalWords}`;

											return (
												<div
													key={`${entry.dateKey}:${entry.seed ?? "legacy"}`}
													className="rounded-lg border border-border/40 bg-muted/20 p-4 space-y-3"
												>
													<div className="flex flex-wrap items-center gap-3">
														<div className="font-semibold">{dateLabel}</div>
														<Badge
															variant={
																entry.completed ? "secondary" : "outline"
															}
														>
															{entry.completed ? "Completat" : "Incomplet"}
														</Badge>
														{entry.legacy ? (
															<Badge variant="outline">Importat</Badge>
														) : null}
														<span className="text-sm text-muted-foreground font-ui">
															{entry.guessCount} intent
															{entry.guessCount === 1 ? "" : "s"} ·{" "}
															{entry.hintsUsed === 1
																? `${entry.hintsUsed} pista`
																: `${entry.hintsUsed} pistes`}
														</span>
													</div>
													<div className="space-y-2">
														<div className="flex items-center justify-between text-sm text-muted-foreground font-ui">
															<span>Paraules trobades</span>
															<span>{progressLabel}</span>
														</div>
														<Progress
															value={entry.guessedWords}
															max={entry.totalWords}
														/>
													</div>
												</div>
											);
										})}
									</div>
									{hasMore ? (
										<div className="flex justify-center pt-1">
											<Button
												variant="outline"
												onClick={onLoadMore}
												disabled={isLoadingMore}
											>
												{isLoadingMore ? "Carregant…" : "Carrega'n més"}
											</Button>
										</div>
									) : null}
								</div>
							</>
						)}
					</div>

					<div className="order-1 lg:order-2">
						<div className="rounded-xl bg-muted/30 p-4 sm:p-5 space-y-4">
							{yesterdayPuzzle ? (
								<>
									<div className="space-y-1.5">
										<h3 className="text-base font-semibold">Resultat d'ahir</h3>
										<PuzzleTitle
											dateKey={yesterdayPuzzle.dateKey}
											numbered={!mini && mode === "regular"}
										/>
									</div>

									{"preview" in yesterdayPuzzle ? (
										<SolvedPuzzleGrid preview={yesterdayPuzzle.preview} />
									) : (
										yesterdayPuzzle.solution
									)}
								</>
							) : null}

							{yesterdayLeaderboard ? (
								<div className="space-y-3 border-t border-border/50 pt-4">
									<div className="space-y-0.5">
										<h4 className="text-base font-semibold">
											Classificació d'ahir
										</h4>
										{yesterdayLeaderboard.entries.length > 0 ? (
											<p className="text-sm text-muted-foreground font-ui">
												{formatParticipationSummary(
													yesterdayLeaderboard.entries,
												)}
											</p>
										) : null}
									</div>
									<ModeratedLeaderboard
										dateKey={yesterdayLeaderboard.dateKey}
										entries={yesterdayLeaderboard.entries}
										emptyMessage="Ningú no va aparèixer ahir al rànquing."
									/>
								</div>
							) : null}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}

export function formatParticipationSummary(
	entries: LeaderboardEntry[],
): string {
	const players = entries.length;
	const completed = entries.filter(
		(entry) => entry.completedAt !== null,
	).length;
	const playersLabel = players === 1 ? "1 jugador" : `${players} jugadors`;
	const completedLabel =
		completed === 0
			? "ningú no el va completar"
			: completed === 1
				? "1 el va completar"
				: `${completed} el van completar`;
	return `${playersLabel} · ${completedLabel}`;
}

type SolvedBoard = {
	puzzle: PuzzleBoard;
	revealedCells: Set<string>;
	cellLetters: Map<string, string>;
};

function toSolvedBoard(preview: DailyPuzzlePreview): SolvedBoard {
	const cellLetters = new Map<string, string>();

	preview.gridLetters.forEach((row, rowIdx) => {
		row.forEach((letter, colIdx) => {
			if (letter) {
				cellLetters.set(`${rowIdx},${colIdx}`, letter);
			}
		});
	});

	return {
		puzzle: {
			rows: preview.rows,
			cols: preview.cols,
			gridMask: preview.gridLetters.map((row) =>
				row.map((letter) => (letter ? { wordIds: [] } : null)),
			),
			wordSlots: preview.wordSlots,
		},
		revealedCells: new Set(cellLetters.keys()),
		cellLetters,
	};
}

// Draws the solution with the board's own grid so its cells cannot drift from
// the ones players solve on.
function SolvedPuzzleGrid({ preview }: { preview: DailyPuzzlePreview }) {
	const { puzzle, revealedCells, cellLetters } = useMemo(
		() => toSolvedBoard(preview),
		[preview],
	);

	return (
		<div className="mx-auto w-full max-w-sm">
			<PuzzleGrid
				puzzle={puzzle}
				revealedCells={revealedCells}
				cellLetters={cellLetters}
				highlightedWordId={null}
			/>
		</div>
	);
}
