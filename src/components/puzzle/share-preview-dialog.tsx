import { Loader2Icon, Share2 } from "lucide-react";
import { type RefObject, useEffect, useId, useState } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { setSkipSharePreview } from "@/lib/anon-identity";
import { canvasToPng } from "@/lib/share-image";

type SharePreviewDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description: string;
	renderCanvas: () => HTMLCanvasElement;
	triggerRef: RefObject<HTMLButtonElement | null>;
	onConfirm: () => void;
};

type Preview =
	| { kind: "loading" }
	| { kind: "ready"; url: string }
	| { kind: "error" };

export function SharePreviewDialog({
	open,
	onOpenChange,
	title,
	description,
	renderCanvas,
	triggerRef,
	onConfirm,
}: SharePreviewDialogProps) {
	const [preview, setPreview] = useState<Preview>({ kind: "loading" });
	const [dontShowAgain, setDontShowAgain] = useState(false);
	const dontShowAgainId = useId();

	useEffect(() => {
		setPreview({ kind: "loading" });
		if (!open) {
			setDontShowAgain(false);
			return;
		}

		let cancelled = false;
		let objectUrl: string | null = null;

		void Promise.resolve()
			.then(() => canvasToPng(renderCanvas()))
			.then((blob) => {
				if (cancelled) return;
				objectUrl = URL.createObjectURL(blob);
				setPreview({ kind: "ready", url: objectUrl });
			})
			.catch(() => {
				if (!cancelled) setPreview({ kind: "error" });
			});

		return () => {
			cancelled = true;
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		};
	}, [open, renderCanvas]);

	return (
		<AlertDialog open={open} onOpenChange={onOpenChange}>
			<AlertDialogContent
				className="data-[size=default]:max-w-sm data-[size=default]:sm:max-w-md"
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					triggerRef.current?.focus();
				}}
			>
				<AlertDialogHeader>
					<AlertDialogTitle className="text-base">{title}</AlertDialogTitle>
					<AlertDialogDescription>{description}</AlertDialogDescription>
				</AlertDialogHeader>

				<div className="bg-muted/40 flex items-center justify-center overflow-hidden rounded-lg border border-border/60 p-3">
					{preview.kind === "ready" ? (
						<img
							src={preview.url}
							alt="Vista prèvia de la imatge a compartir"
							className="max-h-72 w-auto rounded-md"
						/>
					) : preview.kind === "error" ? (
						<p role="status" className="text-sm text-muted-foreground">
							No s'ha pogut generar la vista prèvia.
						</p>
					) : (
						<div className="flex h-40 items-center justify-center text-muted-foreground">
							<Loader2Icon className="size-5 animate-spin" />
						</div>
					)}
				</div>

				<label
					htmlFor={dontShowAgainId}
					className="flex items-center justify-between gap-3 cursor-pointer text-sm text-muted-foreground font-ui"
				>
					<span>No ho tornis a mostrar</span>
					<Switch
						id={dontShowAgainId}
						checked={dontShowAgain}
						onCheckedChange={(next) => {
							setDontShowAgain(next);
							setSkipSharePreview(next);
						}}
					/>
				</label>

				<AlertDialogFooter>
					<AlertDialogCancel>Cancel·lar</AlertDialogCancel>
					<AlertDialogAction onClick={onConfirm}>
						<Share2 className="size-4" />
						Compartir
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
