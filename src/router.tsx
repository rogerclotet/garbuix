import { createBrowserHistory, createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { RouterErrorComponent } from "@/components/router-error";
import { withGameHistory } from "@/lib/game-history";
import { rememberRenderedLoaderData } from "@/lib/offline-loader";
import { initializeSwitcherNotice } from "@/lib/puzzle-local";
import * as TanstackQuery from "./integrations/tanstack-query/root-provider";

// Import the generated route tree
import { routeTree } from "./routeTree.gen";

// Create a new router instance
export const getRouter = () => {
	initializeSwitcherNotice();
	const rqContext = TanstackQuery.getContext();

	const router = createRouter({
		routeTree,
		history:
			typeof window === "undefined"
				? undefined
				: withGameHistory(createBrowserHistory()),
		context: {
			...rqContext,
		},

		defaultErrorComponent: RouterErrorComponent,
		defaultPreload: "intent",
		scrollRestoration: true,
		scrollToTopSelectors: ['[data-scroll-restoration-id="main"]'],
	});

	if (typeof window !== "undefined") rememberRenderedLoaderData(router);

	setupRouterSsrQueryIntegration({
		router,
		queryClient: rqContext.queryClient,
	});

	return router;
};
