import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, ChevronDown, History } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { getDisplayNameHistory } from "@/lib/display-name-history-server-fns";
import { userParticipantId } from "@/lib/leaderboard-types";
import { getMadridTimeZone } from "@/lib/puzzle-dates";

const dateFormatter = new Intl.DateTimeFormat("ca-ES", {
	day: "numeric",
	month: "short",
	hour: "2-digit",
	minute: "2-digit",
	timeZone: getMadridTimeZone(),
});

type HistoryPage = NonNullable<
	Awaited<ReturnType<typeof getDisplayNameHistory>>
>;

export function AdminDisplayNameHistory({
	participantId,
}: {
	participantId: string | null;
}) {
	const { data, error, isPending } = authClient.useSession();
	const user = data?.user;
	if (
		isPending ||
		error ||
		!user?.emailVerified ||
		userParticipantId(user.id) !== participantId
	) {
		return null;
	}
	return <DisplayNameHistory />;
}

function DisplayNameHistory() {
	const [open, setOpen] = useState(false);
	const panelId = useId();

	return (
		<section className="flex flex-col items-start gap-2">
			<Button
				variant="outline"
				size="sm"
				aria-expanded={open}
				aria-controls={panelId}
				onClick={() => setOpen(!open)}
			>
				<History aria-hidden="true" />
				Canvis de nom
				<ChevronDown
					aria-hidden="true"
					className={open ? "rotate-180" : undefined}
				/>
			</Button>
			<div id={panelId} className="w-full" hidden={!open}>
				{open ? <HistoryPanel /> : null}
			</div>
		</section>
	);
}

function HistoryPanel() {
	const fetchHistory = useServerFn(getDisplayNameHistory);
	const [page, setPage] = useState<HistoryPage>({
		entries: [],
		nextCursor: null,
	});
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState(false);

	const loadPage = useCallback(
		async (cursor?: string, signal?: AbortSignal) => {
			setLoading(true);
			setError(false);
			try {
				const result = await fetchHistory({ data: { cursor }, signal });
				if (signal?.aborted) return;
				if (result === null) {
					setPage({ entries: [], nextCursor: null });
					setError(true);
					return;
				}
				setPage((previous) => ({
					entries: cursor
						? [...previous.entries, ...result.entries]
						: result.entries,
					nextCursor: result.nextCursor,
				}));
			} catch {
				if (!signal?.aborted) setError(true);
			} finally {
				if (!signal?.aborted) setLoading(false);
			}
		},
		[fetchHistory],
	);

	useEffect(() => {
		const controller = new AbortController();
		void loadPage(undefined, controller.signal);
		return () => controller.abort();
	}, [loadPage]);

	return (
		<div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-sm sm:px-4">
			{page.entries.length > 0 ? (
				<ul className="divide-y divide-border">
					{page.entries.map((entry) => (
						<li
							key={entry.id}
							className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2"
						>
							<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-medium">
								<span className="wrap-anywhere text-muted-foreground">
									{entry.previousName}
								</span>
								<ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
								<span className="sr-only">ha canviat a</span>
								<span className="wrap-anywhere">{entry.name}</span>
							</div>
							<div className="text-xs text-muted-foreground">
								{entry.participantId.startsWith("anon:")
									? "Convidat"
									: "Compte"}{" "}
								·{" "}
								<time dateTime={entry.changedAt}>
									{dateFormatter.format(new Date(entry.changedAt))}
								</time>
							</div>
						</li>
					))}
				</ul>
			) : null}
			{loading ? (
				<p className="py-2 text-muted-foreground" role="status">
					Carregant els canvis de nom…
				</p>
			) : error ? (
				<p className="py-2 text-muted-foreground" role="alert">
					No s'han pogut carregar els canvis de nom.
				</p>
			) : page.entries.length === 0 ? (
				<p className="py-2 text-muted-foreground">
					Cap canvi de nom en els últims set dies.
				</p>
			) : null}
			{!loading && (error || page.nextCursor) ? (
				<Button
					variant="ghost"
					size="sm"
					onClick={() => void loadPage(page.nextCursor ?? undefined)}
				>
					{error ? "Torna-ho a provar" : "Mostra'n més"}
				</Button>
			) : null}
		</div>
	);
}
