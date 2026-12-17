import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Classic and Quadrat let their word lists scroll below this viewport-sized frame.
export function PuzzleLayout({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			{...props}
			className={cn("puzzle-shell h-full pt-2 lg:py-8", className)}
		/>
	);
}
