import { Lightbulb } from "lucide-react";
import type { PointerEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PuzzleActionButton } from "@/components/puzzle/puzzle-action-button";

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
		<PuzzleActionButton
			compact={compact}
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
				"relative overflow-hidden select-none",
				highlighted &&
					"ring-2 ring-hint ring-offset-2 ring-offset-background bg-hint-fill/10",
			)}
			disabled={!canUseHint}
			aria-description={description}
			aria-label={compact ? label : undefined}
			title={compact ? label : undefined}
		>
			<span
				className="absolute inset-0 bg-hint-fill/25 origin-left"
				style={{ transform: `scaleX(${hintHoldProgress})` }}
				aria-hidden
			/>
			<Lightbulb
				aria-hidden
				className={cn(
					"relative",
					compact ? "size-5" : "w-4 h-4",
					canUseHint ? "text-hint" : "text-muted-foreground/40",
				)}
			/>
			{compact && <span className="relative keypad-count">{compactLabel}</span>}
			<span className={cn("relative", compact && "keypad-label")}>{label}</span>
		</PuzzleActionButton>
	);
}
