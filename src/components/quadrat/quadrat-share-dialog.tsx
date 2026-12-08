import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { usePublishGameShare } from "@/components/puzzle/game-share-store";
import { SharePreviewDialog } from "@/components/puzzle/share-preview-dialog";
import { getSkipSharePreview } from "@/lib/anon-identity";
import {
	buildPuzzleAttemptStats,
	type PuzzleAttemptCounts,
	type QuadratStartingBoard,
	renderPuzzleCardCanvas,
} from "@/lib/puzzle-card";
import { shareCanvasImage } from "@/lib/share-image";

export function QuadratShareDialog({
	puzzle: { dateKey, letters, cellUses, connections },
	guessCount,
	hintsUsed,
}: PuzzleAttemptCounts & { puzzle: QuadratStartingBoard }) {
	const [previewOpen, setPreviewOpen] = useState(false);
	const shareTriggerRef = useRef<HTMLButtonElement | null>(null);
	const renderCanvas = useCallback(
		() =>
			renderPuzzleCardCanvas({
				kind: "quadrat",
				puzzle: { dateKey, letters, cellUses, connections },
				stats: buildPuzzleAttemptStats({ guessCount, hintsUsed }),
			}),
		[dateKey, letters, cellUses, connections, guessCount, hintsUsed],
	);

	const share = useCallback(async () => {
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
	}, [dateKey, renderCanvas]);
	const openShare = useCallback(
		(trigger: HTMLButtonElement) => {
			if (getSkipSharePreview()) {
				void share();
				return;
			}
			shareTriggerRef.current = trigger;
			setPreviewOpen(true);
		},
		[share],
	);
	usePublishGameShare("quadrat", openShare);

	return (
		<SharePreviewDialog
			open={previewOpen}
			onOpenChange={setPreviewOpen}
			title="Compartir el resultat"
			description="La imatge mostra el tauler inicial i el teu resultat sense fer espòilers."
			renderCanvas={renderCanvas}
			triggerRef={shareTriggerRef}
			onConfirm={() => void share()}
		/>
	);
}
