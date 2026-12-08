import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/meta";
import { QuadratHistory } from "@/components/quadrat/quadrat-history";
import { withOfflineFallback } from "@/lib/offline-loader";
import { getQuadratHistoryData } from "@/lib/quadrat-server-fns";

export const Route = createFileRoute("/quadrat/dies-anteriors")({
	loader: withOfflineFallback(() => getQuadratHistoryData()),
	head: () =>
		pageHead({
			path: "/quadrat/dies-anteriors",
			title: "Historial · Garbuix quadrat",
			description:
				"Consulta la solució d’ahir i el teu historial de partides a Garbuix quadrat.",
		}),
	component: QuadratHistoryPage,
});

function QuadratHistoryPage() {
	const data = Route.useLoaderData();
	return <QuadratHistory key={data.userId} data={data} />;
}
