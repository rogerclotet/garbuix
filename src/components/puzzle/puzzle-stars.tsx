import { Star } from "lucide-react";
import type { PuzzleWordSlot } from "@/lib/puzzle-types";

export function PuzzleStars({
	slots,
	foundCount,
	complete,
	game,
}: {
	slots: readonly PuzzleWordSlot[];
	foundCount: number;
	complete: boolean;
	game: "mini" | "syllables";
}) {
	const color = game === "mini" ? "var(--mini-gold)" : "var(--syllable-star)";
	return (
		<div
			className="flex shrink-0 justify-center gap-1"
			role="img"
			aria-label={
				complete
					? "Cinc estrelles"
					: `${foundCount} de ${slots.length} paraules trobades`
			}
		>
			{slots.map((slot, index) => (
				<Star
					key={slot.id}
					aria-hidden
					className="size-5 text-border sm:size-6"
					style={
						index < foundCount ? { color, fill: "currentColor" } : undefined
					}
				/>
			))}
		</div>
	);
}
