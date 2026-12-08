import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { readMiniSaves } from "@/lib/mini-local";
import {
	getAccountPuzzleCache,
	getAnonymousProgress,
} from "@/lib/puzzle-local";
import {
	applyPuzzleEventsChronologically,
	createEmptyProgressState,
	getPuzzlePlayStatus,
} from "@/lib/puzzle-progress";
import { getDailyGameStatuses } from "@/lib/puzzle-server-fns";
import { readQuadratSaves } from "@/lib/quadrat-local";
import { readSyllableSaves } from "@/lib/syllable-local";
import { GAME_PATHS, type GameMode } from "@/lib/use-rendered-route";

type Status = ReturnType<typeof getPuzzlePlayStatus>;

const GAMES = [
	{ mode: "regular", name: "Garbuix!" },
	{ mode: "quadrat", name: "Garbuix quadrat" },
	{ mode: "mini", name: "Garbuix mini" },
	{ mode: "syllables", name: "Garbuix síl·labes" },
] satisfies { mode: GameMode; name: string }[];

function bestStatus(...statuses: Status[]): Status {
	if (statuses.includes("complete")) return "complete";
	return statuses.includes("in-progress") ? "in-progress" : "unplayed";
}

function readLocalStatuses(
	dateKey: string,
	userId: string | null,
): Record<GameMode, Status> {
	const account = userId ? getAccountPuzzleCache(userId, dateKey) : null;
	const accountProgress = account
		? applyPuzzleEventsChronologically(
				account.baseProgress ??
					createEmptyProgressState({
						id: account.puzzleId,
						initialShuffledLetters: [],
					}),
				account.queuedEvents ?? [],
				account.totalWords ?? 0,
			)
		: null;
	return {
		regular: bestStatus(
			getPuzzlePlayStatus(getAnonymousProgress(dateKey)),
			getPuzzlePlayStatus(accountProgress),
		),
		quadrat: bestStatus(
			getPuzzlePlayStatus(readQuadratSaves(null)[dateKey]),
			getPuzzlePlayStatus(userId ? readQuadratSaves(userId)[dateKey] : null),
		),
		mini: bestStatus(
			getPuzzlePlayStatus(readMiniSaves(null)[dateKey]),
			getPuzzlePlayStatus(userId ? readMiniSaves(userId)[dateKey] : null),
		),
		syllables: bestStatus(
			getPuzzlePlayStatus(readSyllableSaves(null)[dateKey]),
			getPuzzlePlayStatus(userId ? readSyllableSaves(userId)[dateKey] : null),
		),
	};
}

export function OtherDailyGames({
	game,
	dateKey,
	userId,
}: {
	game: GameMode;
	dateKey: string;
	userId: string | null;
}) {
	const [statuses, setStatuses] = useState<Record<GameMode, Status> | null>(
		null,
	);

	useEffect(() => {
		const local = readLocalStatuses(dateKey, userId);
		if (
			!userId ||
			GAMES.every(({ mode }) => mode === game || local[mode] === "complete")
		) {
			setStatuses(local);
			return;
		}

		let cancelled = false;
		void getDailyGameStatuses({ data: { dateKey } }).then(
			(result) => {
				if (cancelled) return;
				const remote = result?.userId === userId ? result.statuses : null;
				setStatuses(
					remote
						? {
								regular: bestStatus(local.regular, remote.regular),
								quadrat: bestStatus(local.quadrat, remote.quadrat),
								mini: bestStatus(local.mini, remote.mini),
								syllables: bestStatus(local.syllables, remote.syllables),
							}
						: local,
				);
			},
			() => {
				if (!cancelled) setStatuses(local);
			},
		);
		return () => {
			cancelled = true;
		};
	}, [dateKey, game, userId]);

	if (!statuses) return null;
	const unfinished = GAMES.filter(({ mode }) => mode !== game);
	const games = [
		...unfinished.filter(({ mode }) => statuses[mode] === "in-progress"),
		...unfinished.filter(({ mode }) => statuses[mode] === "unplayed"),
	];
	if (games.length === 0) return null;

	return (
		<details className="group border-t border-border/70 pt-1">
			<summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm font-bold text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
				<ChevronRight aria-hidden className="size-4 group-open:rotate-90" />
				Altres jocs d’avui
			</summary>
			<nav aria-label="Altres jocs d’avui" className="space-y-0.5">
				{games.map(({ mode, name }) => (
					<Link
						key={mode}
						to={GAME_PATHS[mode]}
						className="flex min-h-10 items-center justify-between gap-2 rounded-md px-2 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
					>
						<span className="font-semibold">{name}</span>
						<span className="shrink-0 text-xs text-muted-foreground font-ui">
							{statuses[mode] === "in-progress" ? "En curs" : "Per començar"}
						</span>
					</Link>
				))}
			</nav>
		</details>
	);
}
