import { LogIn, MoreVertical, Share, Smartphone } from "lucide-react";
import { type Ref, useState } from "react";
import { Button } from "@/components/ui/button";

export function SaveProgressPrompt({
	onSignIn,
	onDismiss,
}: {
	onSignIn: () => void;
	onDismiss?: () => void;
}) {
	return (
		<div
			className={
				onDismiss
					? "w-full border-t border-primary/20 pt-2"
					: "rounded-lg border border-primary/20 bg-primary/5 p-3"
			}
		>
			<p className="text-sm font-semibold">
				{onDismiss ? "No perdis la teva ratxa" : "Guarda la teva ratxa"}
			</p>
			<p className="mt-1 text-xs leading-snug text-muted-foreground font-ui">
				Entra amb un compte per desar el progrés i continuar jugant des de
				qualsevol dispositiu.
			</p>
			<div className="mt-2 flex items-center gap-2">
				<Button
					size="sm"
					variant="outline"
					className="flex-1 max-sm:min-h-11"
					onClick={onSignIn}
				>
					<LogIn aria-hidden />
					Entrar
				</Button>
				{onDismiss && (
					<Button
						size="sm"
						variant="ghost"
						className="max-sm:min-h-11"
						onClick={onDismiss}
					>
						Ara no
					</Button>
				)}
			</div>
		</div>
	);
}

export function InstallPrompt({
	ref,
	platform,
	onDismiss,
}: {
	ref: Ref<HTMLElement>;
	platform: "ios" | "android";
	onDismiss: () => void;
}) {
	const [expanded, setExpanded] = useState(false);
	return (
		<aside
			ref={ref}
			aria-label="Instal·la Garbuix!"
			className="mb-4 shrink-0 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm"
		>
			<h3 className="flex items-center gap-2 font-semibold">
				<Smartphone className="size-4 shrink-0 text-primary" aria-hidden />
				Tingues Garbuix! sempre a mà
			</h3>
			<p className="mt-1 font-ui text-muted-foreground">
				Afegeix-lo a la pantalla d'inici per jugar-hi cada dia.
			</p>
			<div className="mt-2 flex gap-2">
				<Button
					variant="outline"
					size="sm"
					className="min-h-11"
					aria-expanded={expanded}
					onClick={() => setExpanded(!expanded)}
				>
					Com fer-ho
				</Button>
				<Button
					variant="ghost"
					size="sm"
					className="min-h-11"
					onClick={onDismiss}
				>
					{expanded ? "Entesos" : "Ara no"}
				</Button>
			</div>
			{expanded && (
				<p className="mt-3 border-t border-primary/20 pt-2 font-ui">
					{platform === "ios" ? (
						<>
							Al Safari, toca <Share className="inline size-4" aria-hidden />{" "}
							Compartir i tria <strong>Afegir a la pantalla d'inici</strong>.
						</>
					) : (
						<>
							Al Chrome, obre el menú{" "}
							<MoreVertical className="inline size-4" aria-hidden /> i tria{" "}
							<strong>Instal·lar l'aplicació</strong> o{" "}
							<strong>Afegir a la pantalla d'inici</strong>.
						</>
					)}
				</p>
			)}
		</aside>
	);
}
