import { createFileRoute, redirect } from "@tanstack/react-router";

// Keep bookmarks to the former standalone leaderboard working.
export const Route = createFileRoute("/classificacio")({
	beforeLoad: () => {
		throw redirect({ to: "/", hash: "classificacio", replace: true });
	},
});
