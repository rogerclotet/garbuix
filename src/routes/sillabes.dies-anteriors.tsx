import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/meta";
import { SyllableHistory } from "@/components/syllables/syllable-history";
import { withOfflineFallback } from "@/lib/offline-loader";
import { getSyllableHistoryData } from "@/lib/syllable-server-fns";

export const Route = createFileRoute("/sillabes/dies-anteriors")({
	loader: withOfflineFallback(() => getSyllableHistoryData()),
	head: () =>
		pageHead({
			path: "/sillabes/dies-anteriors",
			title: "Historial · Garbuix síl·labes",
			description:
				"Consulta la solució d’ahir i el teu historial de partides a Garbuix síl·labes.",
		}),
	component: SyllableHistoryPage,
});

function SyllableHistoryPage() {
	const data = Route.useLoaderData();
	return <SyllableHistory key={data.userId} data={data} />;
}
