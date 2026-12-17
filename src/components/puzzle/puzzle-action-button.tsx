import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function PuzzleActionButton({
	compact = false,
	className,
	...props
}: ComponentProps<typeof Button> & { compact?: boolean }) {
	return (
		<Button
			type="button"
			variant="outline"
			{...props}
			className={cn(
				"daily-pressable daily-pressable-action touch-manipulation font-ui font-medium bg-muted/50 hover:bg-accent",
				compact
					? "h-full w-full gap-0.5 px-0 tabular-nums"
					: "h-11 gap-1.5 px-2 lg:h-10",
				className,
			)}
		/>
	);
}
