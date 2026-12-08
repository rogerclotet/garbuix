import { SOCIAL_CARDS } from "@/components/meta";
import type { GameMode } from "@/lib/use-rendered-route";

const instructions = {
	regular: "Forma paraules per completar el tauler.",
	mini: "Forma cinc paraules amb les lletres del dia.",
	syllables: "Combina síl·labes per trobar cinc paraules.",
	quadrat:
		"Segueix les línies del tauler per formar paraules amb les lletres del dia.",
} satisfies Record<GameMode, string>;

export function PuzzleRules({ game }: { game: GameMode }) {
	return (
		<footer className="shrink-0 border-t border-border/60 py-3 text-sm text-muted-foreground">
			<h2 className="font-bold text-foreground">
				{SOCIAL_CARDS[game].subtitle}
			</h2>
			<p>{instructions[game]}</p>
			<a href="/sobre-el-joc" className="text-link">
				Sobre el joc
			</a>
			<noscript>
				<p>Activa JavaScript per jugar.</p>
			</noscript>
		</footer>
	);
}
