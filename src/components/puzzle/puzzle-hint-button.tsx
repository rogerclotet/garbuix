import { Lightbulb } from "lucide-react";
import type { PointerEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const HINT_HOLD_MS = 600;

// A hint is spent by holding the button, so a stray tap never costs one.
export function PuzzleHintButton({
	canUseHint,
	label,
	compactLabel,
	description,
	highlighted = false,
	onHint,
}: {
	canUseHint: boolean;
	label: string;
	compactLabel?: string;
	description: string;
	// Ringed while the tutorial points at it.
	highlighted?: boolean;
	onHint: () => void;
}) {
	const [hintHoldProgress, setHintHoldProgress] = useState(0);
	const hintHoldFrameRef = useRef<number | null>(null);
	useEffect(
		() => () => {
			if (hintHoldFrameRef.current != null) {
				cancelAnimationFrame(hintHoldFrameRef.current);
			}
		},
		[],
	);

	const cancelHintHold = () => {
		if (hintHoldFrameRef.current != null) {
			cancelAnimationFrame(hintHoldFrameRef.current);
			hintHoldFrameRef.current = null;
		}
		setHintHoldProgress(0);
	};

	const handleHintPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
		if (!canUseHint) return;
		if (event.pointerType === "mouse" && event.button !== 0) return;
		event.preventDefault();
		toast.dismiss("hint-hold");
		event.currentTarget.setPointerCapture(event.pointerId);

		const startTime = performance.now();

		const tick = (now: number) => {
			const progress = Math.min((now - startTime) / HINT_HOLD_MS, 1);
			setHintHoldProgress(progress);

			if (progress < 1) {
				hintHoldFrameRef.current = requestAnimationFrame(tick);
			} else {
				hintHoldFrameRef.current = null;
				setHintHoldProgress(0);
				onHint();
			}
		};

		hintHoldFrameRef.current = requestAnimationFrame(tick);
	};

	const compact = compactLabel !== undefined;

	return (
		<Button
			variant={compact ? "outline" : "ghost"}
			onPointerDown={handleHintPointerDown}
			onPointerUp={() => {
				if (hintHoldFrameRef.current !== null) {
					toast.info(description, { id: "hint-hold", duration: 3000 });
				}
				cancelHintHold();
			}}
			onPointerLeave={cancelHintHold}
			onPointerCancel={cancelHintHold}
			onClick={(event) => {
				// Keyboard and assistive-technology activation has no pointer hold.
				if (event.detail === 0 && canUseHint) onHint();
			}}
			onContextMenu={(e) => e.preventDefault()}
			className={cn(
				"daily-pressable daily-pressable-action touch-manipulation relative overflow-hidden select-none",
				compact
					? "h-full w-full gap-0.5 bg-muted/50 px-0 tabular-nums"
					: "gap-2 h-11 lg:h-10",
				highlighted &&
					"ring-2 ring-amber-500 ring-offset-2 ring-offset-background bg-amber-500/10",
			)}
			disabled={!canUseHint}
			size="lg"
			aria-description={description}
			aria-label={compact ? label : undefined}
			title={compact ? label : undefined}
		>
			<span
				className="absolute inset-0 bg-amber-400/25 origin-left"
				style={{ transform: `scaleX(${hintHoldProgress})` }}
				aria-hidden
			/>
			<Lightbulb
				aria-hidden
				className={cn(
					"relative",
					compact ? "size-5" : "w-4 h-4",
					canUseHint ? "text-amber-500" : "text-muted-foreground/40",
				)}
			/>
			<span className="relative">{compactLabel ?? label}</span>
		</Button>
	);
}
