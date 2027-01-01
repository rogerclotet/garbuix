import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { RouterErrorComponent } from "@/components/router-error";
import { rememberRenderedLoaderData } from "@/lib/offline-loader";
import * as TanstackQuery from "./integrations/tanstack-query/root-provider";

// Import the generated route tree
import { routeTree } from "./routeTree.gen";

// Create a new router instance
export const getRouter = () => {
	const rqContext = TanstackQuery.getContext();

	const router = createRouter({
		routeTree,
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
