import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/meta";
import { PuzzleLoadingPage } from "@/components/puzzle/puzzle-loading";
import { Quadrat } from "@/components/quadrat/quadrat";
import { withOfflineFallback } from "@/lib/offline-loader";
import { getQuadratPageData } from "@/lib/quadrat-server-fns";

export const Route = createFileRoute("/quadrat/")({
	loader: withOfflineFallback(() => getQuadratPageData()),
	pendingComponent: PuzzleLoadingPage,
	head: () =>
		pageHead({
			path: "/quadrat",
			title: "Garbuix quadrat · Joc de paraules en català",
			description:
				"Troba les paraules amagades en un tauler de 4 × 4 lletres. Cada dia hi ha un quadrat nou per resoldre en català.",
		}),
	component: QuadratPage,
});

function QuadratPage() {
	const data = Route.useLoaderData();
	return (
		<Quadrat key={`${data.puzzle.id}:${data.userId}`} initialData={data} />
	);
}
