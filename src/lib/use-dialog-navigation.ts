import { useRouter, useRouterState } from "@tanstack/react-router";

type DialogHash =
	"com-shi-juga" | "tutorial" | "estadistiques" | "classificacio";

declare module "@tanstack/react-router" {
	interface HistoryState {
		dialogEntry?: boolean;
	}
}

// Changing only state at the same URL reruns the puzzle loaders. A fragment
// keeps the board mounted and lets Back and Forward control the dialog.
export function useDialogNavigation(hash: DialogHash) {
	const router = useRouter();
	const open = useRouterState({
		select: ({ location }) => location.hash === hash,
	});
	function setOpen(next: boolean) {
		const { location } = router.state;
		if (next === (location.hash === hash)) return;
		if (!next && location.state.dialogEntry) {
			router.history.back();
			return;
		}
		// Close a direct link in place. Switching from Quadrat help to its
		// tutorial also reuses the entry so Back goes straight to the board.
		void router.navigate({
			search: true,
			hash: next ? hash : "",
			state: (previous) => ({ ...previous, dialogEntry: next }),
			resetScroll: false,
			hashScrollIntoView: false,
			replace: !next || location.state.dialogEntry,
		});
	}
	return { open, setOpen };
}
