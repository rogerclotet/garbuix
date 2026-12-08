import { Logo, QuadratLogo } from "@/components/logo";
import type { GameMode } from "@/lib/use-rendered-route";

const GAME_LABELS = {
	regular: { name: null, color: "var(--game-regular)" },
	quadrat: { name: "quadrat", color: "var(--game-quadrat)" },
	mini: { name: "mini", color: "var(--game-mini)" },
	syllables: { name: "síl·labes", color: "var(--game-syllables)" },
} satisfies Record<GameMode, { name: string | null; color: string }>;

export function GameLinkLabel({ game }: { game: GameMode }) {
	const { name, color } = GAME_LABELS[game];
	const Icon = game === "quadrat" ? QuadratLogo : Logo;
	return (
		<>
			<Icon
				className={
					game === "quadrat" ? "size-4 shrink-0 p-0.5" : "size-4 shrink-0"
				}
				style={{ color }}
				aria-hidden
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
		</>
	);
}
