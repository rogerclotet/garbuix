import { createFileRoute } from "@tanstack/react-router";
import { History } from "@/components/history/history";
import { pageHead } from "@/components/meta";
import { withOfflineFallback } from "@/lib/offline-loader";
import { getHistoryPageData } from "@/lib/puzzle-server-fns";

export const Route = createFileRoute("/dies-anteriors")({
	head: () =>
		pageHead({
			path: "/dies-anteriors",
			title: "Dies anteriors · Garbuix!",
			description:
				"Consulta la solució dels mots encreuats d’ahir i el teu historial de partides a Garbuix.",
		}),
	loader: withOfflineFallback(() => getHistoryPageData()),
	component: HistoryPage,
});

function HistoryPage() {
	return <History initialData={Route.useLoaderData()} />;
}
