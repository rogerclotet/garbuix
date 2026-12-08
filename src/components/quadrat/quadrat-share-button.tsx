import { Share2 } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { SharePreviewDialog } from "@/components/puzzle/share-preview-dialog";
import { Button } from "@/components/ui/button";
import { getSkipSharePreview } from "@/lib/anon-identity";
import {
	buildPuzzleAttemptStats,
	type PuzzleAttemptCounts,
	type QuadratStartingBoard,
	renderPuzzleCardCanvas,
} from "@/lib/puzzle-card";
import { shareCanvasImage } from "@/lib/share-image";

export function QuadratShareButton({
	puzzle: { dateKey, letters, cellUses, connections },
	guessCount,
	hintsUsed,
}: PuzzleAttemptCounts & { puzzle: QuadratStartingBoard }) {
	const [previewOpen, setPreviewOpen] = useState(false);
	const renderCanvas = useCallback(
		() =>
			renderPuzzleCardCanvas({
				kind: "quadrat",
				puzzle: { dateKey, letters, cellUses, connections },
				stats: buildPuzzleAttemptStats({ guessCount, hintsUsed }),
			}),
		[dateKey, letters, cellUses, connections, guessCount, hintsUsed],
	);

	const share = async () => {
		try {
			const result = await shareCanvasImage({
				canvas: renderCanvas(),
				filename: `garbuix-quadrat-${dateKey}.png`,
				text: "Garbuix quadrat https://garbuix.app/quadrat",
			});
			if (result === "copied") toast.success("Imatge copiada!");
		} catch {
			toast.error("No s'ha pogut compartir");
		}
	};

	return (
		<SharePreviewDialog
			open={previewOpen}
			onOpenChange={setPreviewOpen}
			title="Compartir el resultat"
			description="La imatge mostra el tauler inicial i el teu resultat sense fer espòilers."
			renderCanvas={renderCanvas}
			onConfirm={() => void share()}
			trigger={
				<Button
					size="sm"
					className="mt-3"
					onClick={(event) => {
						if (getSkipSharePreview()) {
							event.preventDefault();
							void share();
						}
					}}
				>
					<Share2 className="size-4" />
					Compartir resultat
				</Button>
			}
		/>
	);
}
