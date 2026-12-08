import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/meta";
import { PuzzleLoadingPage } from "@/components/puzzle/puzzle-loading";
import { Syllable } from "@/components/syllables/syllable";
import { withOfflineFallback } from "@/lib/offline-loader";
import { getSyllablePageData } from "@/lib/syllable-server-fns";

export const Route = createFileRoute("/sillabes/")({
	loader: withOfflineFallback(() => getSyllablePageData()),
	pendingComponent: PuzzleLoadingPage,
	head: () =>
		pageHead({
			path: "/sillabes",
			title: "Garbuix síl·labes · Joc de síl·labes en català",
			description:
				"Combina síl·labes per trobar cinc paraules i completar uns mots encreuats en català. Cada dia hi ha un repte nou.",
		}),
	component: SyllablePage,
});

function SyllablePage() {
	const data = Route.useLoaderData();
	return (
		<Syllable key={`${data.puzzle.id}:${data.userId}`} initialData={data} />
	);
}
