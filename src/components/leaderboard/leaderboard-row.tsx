import { type ReactNode, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type {
	LeaderboardEntry,
	LeaderboardHiddenReason,
} from "@/lib/leaderboard-types";
import { formatMadridTime } from "@/lib/puzzle-dates";
import { initialsFromName } from "@/lib/user-profile";
import { cn } from "@/lib/utils";

type LeaderboardRowProps = {
	rank?: number;
	entry: LeaderboardEntry;
	highlighted?: boolean;
	hiddenReason?: LeaderboardHiddenReason;
	renderAvatar?: (avatar: ReactNode) => ReactNode;
};

export function LeaderboardRow({
	rank,
	entry,
	highlighted = false,
	hiddenReason,
	renderAvatar,
}: LeaderboardRowProps) {
	const completed = entry.completedAt != null;
	const avatar = (
		<Avatar className="size-8 shrink-0 border border-border">
			{entry.image ? (
				<AvatarImage
					src={entry.image}
					alt={entry.name}
					referrerPolicy="no-referrer"
				/>
			) : (
				<AvatarFallback className="bg-muted text-muted-foreground text-xs">
					{initialsFromName(entry.name)}
				</AvatarFallback>
			)}
		</Avatar>
	);
	return (
		<li
			value={rank}
			className={cn(
				"flex items-center gap-3 rounded-md border border-transparent py-2 pr-3 pl-2",
				highlighted && "border-border bg-muted/60 text-foreground",
			)}
			aria-current={highlighted ? "true" : undefined}
		>
			<span
				aria-hidden={rank == null || undefined}
				className="w-6 shrink-0 text-right font-mono text-muted-foreground text-sm tabular-nums"
			>
				{rank ?? "–"}
			</span>
			{renderAvatar ? renderAvatar(avatar) : avatar}
			<div className="@container flex min-w-0 flex-1 flex-col gap-0.5">
				<div className="flex min-w-0 items-baseline justify-between gap-2">
					<span className="min-w-0 truncate text-sm font-medium">
						{entry.name}
					</span>
					<div className="shrink-0 font-semibold text-sm tabular-nums">
						{entry.wordsFound}
						<span className="text-muted-foreground"> / {entry.totalWords}</span>
					</div>
				</div>
				<div className="flex min-w-0 items-baseline justify-between gap-2 text-muted-foreground text-xs">
					<span className="relative min-w-0 truncate">
						{completed ? (
							<>
								<span className="@max-[15rem]:sr-only">Completat a les </span>
								{formatMadridTime(entry.completedAt ?? "")}
							</>
						) : null}
					</span>
					<span className="shrink-0">
						{entry.clueCount} {entry.clueCount === 1 ? "pista" : "pistes"} ·{" "}
						{entry.tryCount} {entry.tryCount === 1 ? "intent" : "intents"}
					</span>
				</div>
				{hiddenReason ? <VisibilityBadge reason={hiddenReason} /> : null}
			</div>
		</li>
	);
}

function VisibilityBadge({ reason }: { reason: LeaderboardHiddenReason }) {
	const [open, setOpen] = useState(false);
	const banned = reason === "banned";
	return (
		<Tooltip open={open} onOpenChange={setOpen}>
			<TooltipTrigger asChild>
				<Badge
					asChild
					variant={banned ? "destructive" : "outline"}
					className="mt-1"
				>
					<button
						type="button"
						onClick={(event) => {
							// Radix closes on click by default. Toggle so the reason is
							// reachable from a touch screen as well.
							event.preventDefault();
							setOpen((current) => !current);
						}}
					>
						{banned ? "Fora de la classificació" : "Resultat ocult"}
					</button>
				</Badge>
			</TooltipTrigger>
			<TooltipContent sideOffset={6}>
				{banned
					? "Aquesta persona ha quedat fora de la classificació després que es marquessin resultats seus en tres dies diferents."
					: "Aquest resultat s’ha amagat de la classificació d’aquest dia després d’una revisió manual."}
			</TooltipContent>
		</Tooltip>
	);
}
