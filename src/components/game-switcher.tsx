import { Link } from "@tanstack/react-router";
import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Logo, QuadratLogo } from "@/components/logo";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { consumeSwitcherNotice } from "@/lib/puzzle-local";
import { GAME_PATHS, type GameMode } from "@/lib/use-rendered-route";

const games = {
	regular: { name: null, accent: null },
	quadrat: { name: "quadrat", accent: "var(--quadrat-accent)" },
	mini: { name: "mini", accent: "var(--mini-gold)" },
	syllables: { name: "síl·labes", accent: "var(--syllable-star)" },
} satisfies Record<GameMode, { name: string | null; accent: string | null }>;

export function GameSwitcher({
	game,
	onReturnToGarbuix,
}: {
	game: GameMode;
	onReturnToGarbuix: () => void;
}) {
	const [open, setOpen] = useState(false);
	const current = games[game];
	return (
		<DropdownMenu
			open={open}
			onOpenChange={(next) => {
				if (next) consumeSwitcherNotice();
				setOpen(next);
			}}
		>
			<h1 className="min-w-0 text-2xl font-bold text-primary max-[350px]:text-xl">
				<DropdownMenuTrigger
					className="group flex h-11 max-w-full cursor-pointer items-center gap-1.5 rounded-md outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:h-9"
					aria-label={`Canvia de joc, ${current.name ? `Garbuix ${current.name}` : "Garbuix!"}`}
				>
					<span className="truncate">
						{current.name ? (
							<>
								Garbuix{" "}
								<span style={{ color: current.accent }}>{current.name}</span>
							</>
						) : (
							"Garbuix!"
						)}
					</span>
					<ChevronDown
						aria-hidden
						className="size-4 shrink-0 motion-safe:transition-transform group-data-[state=open]:rotate-180"
						strokeWidth={2.5}
					/>
				</DropdownMenuTrigger>
			</h1>
			<DropdownMenuContent
				align="start"
				sideOffset={4}
				collisionPadding={8}
				className="w-60 p-1.5 sm:p-1.5"
			>
				{(Object.keys(games) as GameMode[]).map((mode) => {
					const selected = game === mode;
					const { name } = games[mode];
					const Icon = mode === "quadrat" ? QuadratLogo : Logo;
					const color = `var(--game-${mode})`;
					return (
						<DropdownMenuItem
							key={mode}
							asChild
							className="min-h-12 cursor-pointer gap-3 px-3 text-base font-bold aria-[current=page]:bg-primary/10 sm:min-h-11 sm:gap-3 sm:px-3 sm:text-base"
						>
							<Link
								to={GAME_PATHS[mode]}
								activeOptions={{ exact: true }}
								aria-current={selected ? "page" : undefined}
								onClick={(event) => {
									if (
										event.button !== 0 ||
										event.ctrlKey ||
										event.metaKey ||
										event.altKey ||
										event.shiftKey
									)
										return;
									setOpen(false);
									if (selected || mode === "regular") {
										event.preventDefault();
										if (!selected) onReturnToGarbuix();
									}
								}}
							>
								<Icon
									aria-hidden
									className={mode === "quadrat" ? "size-6 p-0.5" : "size-6"}
									style={{ color }}
								/>
								<span>
									{name ? (
										<>
											Garbuix <span style={{ color }}>{name}</span>
										</>
									) : (
										"Garbuix!"
									)}
								</span>
								{selected && (
									<Check
										aria-hidden
										className="ml-auto size-4 text-primary"
										strokeWidth={2.5}
									/>
								)}
							</Link>
						</DropdownMenuItem>
					);
				})}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
