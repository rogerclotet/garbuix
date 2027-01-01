import { MoreVertical, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { isStandaloneDisplayMode } from "@/components/orientation-lock";

export type InstallPlatform = "ios" | "android";

export const installBenefits =
	"Obre Garbuix! amb un sol toc des de la pantalla d’inici. Sense la barra d’adreces del navegador, tindràs més espai per jugar.";

export function useInstallPlatform(onInstalled?: () => void) {
	const [platform, setPlatform] = useState<InstallPlatform | null>(null);
	useEffect(() => {
		if (isStandaloneDisplayMode()) {
			onInstalled?.();
			return;
		}
		const ua = navigator.userAgent;
		if (
			/iPad|iPhone|iPod/i.test(ua) ||
			(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
		)
			setPlatform("ios");
		else if (/Android/i.test(ua)) setPlatform("android");
		else return;
		function installed() {
			onInstalled?.();
			setPlatform(null);
		}
		window.addEventListener("appinstalled", installed);
		return () => window.removeEventListener("appinstalled", installed);
	}, [onInstalled]);
	return platform;
}

export function InstallInstructions({
	platform,
}: {
	platform: InstallPlatform;
}) {
	return (
		<ol className="list-decimal space-y-2 pl-5 text-left font-ui text-sm text-foreground marker:font-semibold marker:text-primary">
			{platform === "ios" ? (
				<>
					<li>
						Al Safari, toca <Share className="inline size-4" aria-hidden />{" "}
						<strong>Compartir</strong>. Si no ho veus, obre el menú{" "}
						<strong>Més</strong> (…).
					</li>
					<li>
						Desplaça’t cap avall i toca{" "}
						<strong>Afegir a la pantalla d’inici</strong>. Si no hi surt, toca{" "}
						<strong>Editar accions</strong> per afegir aquesta opció.
					</li>
					<li>
						Si apareix <strong>Obrir com a app web</strong>, activa-ho. Toca{" "}
						<strong>Afegir</strong>.
					</li>
				</>
			) : (
				<>
					<li>
						Al Chrome, toca el menú{" "}
						<MoreVertical className="inline size-4" aria-hidden />{" "}
						<strong>Més</strong>, al costat de la barra d’adreces.
					</li>
					<li>
						Tria <strong>Instal·la i crea una drecera</strong>. Segons la
						versió, pot dir <strong>Afegeix a la pantalla d’inici</strong> o{" "}
						<strong>Instal·la l’aplicació</strong>.
					</li>
					<li>
						Toca <strong>Instal·la</strong> i confirma la instal·lació si t’ho
						demana.
					</li>
				</>
			)}
		</ol>
	);
}
