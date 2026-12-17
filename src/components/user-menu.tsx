import { getRouteApi, Link } from "@tanstack/react-router";
import {
	ChevronRight,
	HelpCircle,
	History,
	Info,
	LogIn,
	LogOut,
	Menu,
	MessagesSquare,
	Moon,
	Settings,
	Sun,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { openHowToPlay } from "@/components/daily/how-to-play-store";
import { openSignIn } from "@/components/sign-in/sign-in-store";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { consumeSwitcherNotice } from "@/lib/puzzle-local";
import { useActiveSessionUser } from "@/lib/use-active-session-user";
import {
	GAME_PATHS,
	type GameMode,
	useRenderedGame,
	validatePreferencesSearch,
} from "@/lib/use-rendered-route";
import { useSignOut } from "@/lib/use-sign-out";
import { initialsFromName } from "@/lib/user-profile";

const REDDIT_COMMUNITY_URL = "https://www.reddit.com/r/garbuix";

const HISTORY_PATHS = {
	regular: "/dies-anteriors",
	mini: "/mini/dies-anteriors",
	syllables: "/sillabes/dies-anteriors",
	quadrat: "/quadrat/dies-anteriors",
} as const satisfies Record<GameMode, string>;

const rootRoute = getRouteApi("__root__");

function ThemeMenuToggle() {
	const { resolvedTheme, setTheme } = useTheme();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	const isDark = mounted && resolvedTheme === "dark";

	return (
		<DropdownMenuItem
			onSelect={(event) => {
				event.preventDefault();
				const next = isDark ? "light" : "dark";
				setTheme(next);
			}}
		>
			{isDark ? <Moon className="size-4" /> : <Sun className="size-4" />}
			<span>Mode fosc</span>
			<Switch
				checked={isDark}
				aria-hidden
				tabIndex={-1}
				className="pointer-events-none ml-auto"
			/>
		</DropdownMenuItem>
	);
}

export function UserMenu({ showGameHint }: { showGameHint: boolean }) {
	const [showNotice, setShowNotice] = useState(false);
	const game = useRenderedGame();
	const preferencesSearch = validatePreferencesSearch({
		joc: GAME_PATHS[game].slice(1),
	});
	const isRegular = game === "regular";
	const rootData = rootRoute.useLoaderData();
	const { activeUser, session } = useActiveSessionUser(rootData.sessionUser);
	const { signingOut, handleSignOut } = useSignOut(session);

	const [failedImageSrc, setFailedImageSrc] = useState<string | null>(null);

	const triggerLabel = activeUser
		? `Obrir el menú de ${activeUser.name}`
		: "Obrir el menú";
	const imageSrc = activeUser?.image ?? null;
	const showUserImage = Boolean(imageSrc) && failedImageSrc !== imageSrc;
	const avatarInitials = activeUser ? initialsFromName(activeUser.name) : "";

	return (
		<DropdownMenu
			onOpenChange={(open) => {
				if (open) setShowNotice(showGameHint && consumeSwitcherNotice());
			}}
		>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="icon-lg"
					className="size-11 rounded-full text-foreground hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/20 sm:size-9"
					aria-label={triggerLabel}
				>
					<Menu className="size-5 sm:size-4" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				className="w-[min(15rem,calc(100vw-1rem))] sm:w-56"
			>
				{activeUser ? (
					<>
						{isRegular ? (
							<DropdownMenuItem asChild className="gap-2 font-medium sm:gap-2">
								<Link
									to="/preferencies"
									search={preferencesSearch}
									aria-label="Obrir el perfil"
								>
									<Avatar className="size-8 shrink-0 border border-border">
										{showUserImage ? (
											<AvatarImage
												src={activeUser.image ?? undefined}
												alt={activeUser.name}
												referrerPolicy="no-referrer"
												onError={() => {
													setFailedImageSrc(imageSrc);
												}}
											/>
										) : (
											<AvatarFallback className="bg-muted text-muted-foreground text-xs">
												{avatarInitials}
											</AvatarFallback>
										)}
									</Avatar>
									<span className="min-w-0 truncate text-foreground text-sm">
										{activeUser.name}
									</span>
									<ChevronRight className="ml-auto size-4" />
								</Link>
							</DropdownMenuItem>
						) : (
							<DropdownMenuLabel className="truncate">
								{activeUser.name}
							</DropdownMenuLabel>
						)}
						<DropdownMenuSeparator />
					</>
				) : (
					<>
						{session.isPending ? (
							<DropdownMenuItem disabled>
								<Menu className="size-4" />
								<span>Compte...</span>
							</DropdownMenuItem>
						) : (
							<DropdownMenuItem onSelect={openSignIn}>
								<LogIn className="size-4" />
								<span>Entrar</span>
							</DropdownMenuItem>
						)}
						<DropdownMenuSeparator />
					</>
				)}
				{isRegular ? (
					<DropdownMenuItem asChild>
						<a
							href={REDDIT_COMMUNITY_URL}
							target="_blank"
							rel="noopener noreferrer"
						>
							<MessagesSquare className="size-4" />
							<span>Comunitat de Reddit</span>
						</a>
					</DropdownMenuItem>
				) : null}
				<DropdownMenuItem asChild>
					<Link to={HISTORY_PATHS[game]}>
						<History className="size-4" />
						<span>Historial</span>
					</Link>
				</DropdownMenuItem>
				<DropdownMenuItem
					onSelect={() => {
						openHowToPlay();
					}}
				>
					<HelpCircle className="size-4" />
					<span>Com s'hi juga</span>
				</DropdownMenuItem>
				<DropdownMenuItem asChild>
					<Link to="/sobre-el-joc">
						<Info className="size-4" />
						<span>Sobre el joc</span>
					</Link>
				</DropdownMenuItem>
				<DropdownMenuItem asChild>
					<Link to="/preferencies" search={preferencesSearch}>
						<Settings className="size-4" />
						<span>Preferències</span>
					</Link>
				</DropdownMenuItem>
				<ThemeMenuToggle />
				{showNotice && (
					<DropdownMenuLabel
						role="note"
						className="m-1 flex items-start gap-2 rounded-xl bg-primary/10 px-2.5 py-2.5 text-sm text-foreground sm:px-2.5 sm:py-2.5 sm:text-sm"
					>
						<Info aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
						<span>
							Per canviar de joc, toca el{" "}
							<strong className="text-primary">
								títol de dalt a l’esquerra
							</strong>
							.
						</span>
					</DropdownMenuLabel>
				)}
				{activeUser && !isRegular && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem
							disabled={session.isPending || signingOut}
							onSelect={() => void handleSignOut()}
						>
							<LogOut className="size-4" />
							<span>{signingOut ? "Tancant sessió..." : "Tancar sessió"}</span>
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
