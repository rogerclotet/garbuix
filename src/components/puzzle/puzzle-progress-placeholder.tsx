import { Button } from "@/components/ui/button";

export function PuzzleProgressPlaceholder({
	compact = false,
	onRetry,
}: {
	compact?: boolean;
	onRetry?: () => void;
}) {
	return (
		<div
			className={
				compact
					? "flex min-h-5 shrink-0 items-center justify-center sm:min-h-6"
					: "flex min-h-15 items-center justify-center rounded-lg bg-muted/40"
			}
		>
			<div role="status" className="sr-only">
				{onRetry
					? "No s'ha pogut carregar el progrés"
					: "Carregant el progrés…"}
			</div>
			{onRetry ? (
				<Button type="button" size="sm" variant="outline" onClick={onRetry}>
					Torna a carregar el progrés
				</Button>
			) : compact ? (
				<div aria-hidden className="h-2 w-24 rounded-full bg-muted" />
			) : null}
		</div>
	);
}
