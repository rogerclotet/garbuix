import { createFileRoute } from "@tanstack/react-router";
import { pageHead, SOCIAL_CARDS } from "@/components/meta";
import { Mini } from "@/components/mini/mini";
import { PuzzleLoadingPage } from "@/components/puzzle/puzzle-loading";
import { getMiniPageData } from "@/lib/mini-server-fns";
import { withOfflineFallback } from "@/lib/offline-loader";

export const Route = createFileRoute("/mini/")({
	loader: withOfflineFallback(() => getMiniPageData()),
	pendingComponent: PuzzleLoadingPage,
	head: () =>
		pageHead({
			path: "/mini",
			title: `${SOCIAL_CARDS.mini.title} · ${SOCIAL_CARDS.mini.subtitle}`,
			description:
				"Troba cinc paraules curtes i completa un nou tauler de mots encreuats en català cada dia.",
		}),
	component: MiniPage,
});

function MiniPage() {
	const data = Route.useLoaderData();
	return <Mini key={`${data.puzzle.id}:${data.userId}`} initialData={data} />;
}
