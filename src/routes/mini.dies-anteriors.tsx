import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/meta";
import { MiniHistory } from "@/components/mini/mini-history";
import { getMiniHistoryData } from "@/lib/mini-server-fns";
import { withOfflineFallback } from "@/lib/offline-loader";

export const Route = createFileRoute("/mini/dies-anteriors")({
	loader: withOfflineFallback(() => getMiniHistoryData()),
	head: () =>
		pageHead({
			path: "/mini/dies-anteriors",
			title: "Historial · Garbuix mini",
			description:
				"Consulta la solució d’ahir i el teu historial de partides a Garbuix mini.",
		}),
	component: MiniHistoryPage,
});

function MiniHistoryPage() {
	const data = Route.useLoaderData();
	return <MiniHistory key={data.userId} data={data} />;
}
