import { useNavigate, useRouter } from "@tanstack/react-router";
import { ChevronLeft, HelpingHand, Share2 } from "lucide-react";
import { HowToPlayDialog } from "@/components/daily/how-to-play-dialog";
import { GameSwitcher } from "@/components/game-switcher";
import { LeaderboardDialog } from "@/components/leaderboard/leaderboard-dialog";
import { MiniHelpDialog } from "@/components/mini/mini-help-dialog";
import { useGameShareAction } from "@/components/puzzle/game-share-store";
import { QuadratHelpDialog } from "@/components/quadrat/quadrat-help-dialog";
import { QuadratTutorialDialog } from "@/components/quadrat/quadrat-tutorial-dialog";
import { SyllableHelpDialog } from "@/components/syllables/syllable-help-dialog";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/user-menu";
import { WORD_LIST_SECTION_ID, wordRowId } from "@/lib/clue-request-types";
import { useClueRequests } from "@/lib/use-clue-requests";
import { useDialogNavigation } from "@/lib/use-dialog-navigation";
import {
	GAME_PATHS,
	useRenderedGame,
	useRenderedPathname,
} from "@/lib/use-rendered-route";

const INNER_PAGE_TITLES: Record<string, string> = {
	"/dies-anteriors": "Historial",
	"/preferencies": "Preferències",
	"/sobre-el-joc": "Sobre el joc",
	"/privacitat": "Privacitat",
	"/condicions": "Condicions d'ús",
	"/mini/dies-anteriors": "Historial mini",
	"/sillabes/dies-anteriors": "Historial síl·labes",
	"/quadrat/dies-anteriors": "Historial quadrat",
};

export default function Header() {
	const game = useRenderedGame();
	const gamePath = GAME_PATHS[game];
	const pathname = useRenderedPathname();
	const innerTitle = INNER_PAGE_TITLES[pathname];
	const { open: howToPlayOpen, setOpen: setHowToPlayOpen } =
		useDialogNavigation("com-shi-juga");
	const { open: quadratTutorialOpen, setOpen: setQuadratTutorialOpen } =
		useDialogNavigation("tutorial");
	const shareAction = useGameShareAction();
	const navigate = useNavigate();
	const router = useRouter();
	const { incomingRequests } = useClueRequests();
	// "How many players are requesting help" — distinct askers, not raw requests.
	const helpRequestCount = new Set(
		incomingRequests.map((request) => request.requesterId),
	).size;

	const goToWordList = () => {
		// Scroll straight to the first requested word's row. scrollIntoView walks
		// every scrollable ancestor, so it also moves the word list's own inner
		// scroll on desktop — not just the page. Falls back to the section header.
		const firstWordId = incomingRequests[0]?.wordId;
		const scrollToTarget = () => {
			const target =
				(firstWordId != null
					? document.getElementById(wordRowId(firstWordId))
					: null) ?? document.getElementById(WORD_LIST_SECTION_ID);
			target?.scrollIntoView({ behavior: "smooth", block: "center" });
		};
		if (pathname === "/") {
			scrollToTarget();
			return;
		}
		void navigate({ to: "/" }).then(() => {
			window.setTimeout(scrollToTarget, 150);
		});
	};

	const goBack = () => {
		if (router.history.canGoBack()) router.history.back();
		else void navigate({ to: gamePath, replace: true });
	};

	// Share / trophy / help badge / avatar. The share action is the one the
	// progress meters used to own. Inner pages (dies anteriors,
	// preferències) drop the share and ranking actions.
	const actionButtons = (showNav: boolean) => (
		<div className="flex items-center gap-1">
			{pathname === gamePath && shareAction?.game === game ? (
				<Button
					variant="ghost"
					size="icon"
					onClick={(event) => shareAction.onShare(event.currentTarget)}
					className="rounded-full size-11 text-foreground hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/20 sm:size-9"
					aria-label={
						game === "regular" ? "Compartir progrés" : "Compartir resultat"
					}
				>
					<Share2 className="size-5" />
				</Button>
			) : null}
			{showNav ? <LeaderboardDialog /> : null}
			{pathname === "/" && helpRequestCount > 0 ? (
				<Button
					variant="ghost"
					size="icon"
					onClick={goToWordList}
					className="relative rounded-full size-11 text-foreground hover:bg-muted sm:size-9"
					aria-label={`${helpRequestCount} ${
						helpRequestCount === 1
							? "jugador demana ajuda"
							: "jugadors demanen ajuda"
					}`}
				>
					<HelpingHand className="size-5" />
					<span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-bold text-primary-foreground tabular-nums">
						{helpRequestCount > 9 ? "9+" : helpRequestCount}
					</span>
				</Button>
			) : null}
			<UserMenu showGames={!innerTitle} />
		</div>
	);

	const dialogs = (
		<>
			{game === "quadrat" ? (
				<>
					<QuadratHelpDialog
						open={howToPlayOpen}
						onOpenChange={setHowToPlayOpen}
					/>
					<QuadratTutorialDialog
						open={quadratTutorialOpen}
						onOpenChange={setQuadratTutorialOpen}
					/>
				</>
			) : game === "syllables" ? (
				<SyllableHelpDialog
					open={howToPlayOpen}
					onOpenChange={setHowToPlayOpen}
				/>
			) : game === "mini" ? (
				<MiniHelpDialog open={howToPlayOpen} onOpenChange={setHowToPlayOpen} />
			) : (
				<HowToPlayDialog open={howToPlayOpen} onOpenChange={setHowToPlayOpen} />
			)}
		</>
	);

	return (
		<header className="game-header bg-background">
			<div className="puzzle-shell pb-1 sm:pb-1.5 pt-[calc(env(safe-area-inset-top)+0.75rem)] sm:pt-[calc(env(safe-area-inset-top)+1rem)]">
				<div className="flex items-center justify-between gap-2">
					{innerTitle ? (
						<div className="flex min-w-0 items-center gap-1 sm:gap-2">
							<Button
								variant="ghost"
								size="icon-lg"
								onClick={goBack}
								className="size-11 -ml-2 rounded-full text-foreground hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/20 sm:size-9 sm:-ml-1"
								aria-label="Tornar"
							>
								<ChevronLeft className="size-6 sm:size-5" />
							</Button>
							<h1 className="truncate text-xl sm:text-2xl font-bold text-primary">
								{innerTitle}
							</h1>
						</div>
					) : (
						<GameSwitcher game={game} />
					)}
					{actionButtons(!innerTitle && game === "regular")}
				</div>
			</div>
			{dialogs}
		</header>
	);
}
