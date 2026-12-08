import {
	sentryGlobalFunctionMiddleware,
	sentryGlobalRequestMiddleware,
} from "@sentry/tanstackstart-react";
import { createMiddleware, createStart } from "@tanstack/react-start";
import { env } from "@/env";
import { getSecurityHeaders } from "@/lib/security-headers";

// Runs for every request Start handles — SSR documents, server functions and
// the API routes. Nitro route rules cover static assets but never reach these,
// so the headers are applied here too.
const securityHeadersMiddleware = createMiddleware({ type: "request" }).server(
	async ({ next }) => {
		const result = await next();
		const headers = getSecurityHeaders(
			process.env.NODE_ENV === "production",
			env.VITE_SENTRY_DSN,
		);
		// HTML carries the requesting account's progress. A reload should fetch
		// a fresh document for the current session and deployment.
		if (
			result.response.headers.get("Content-Type")?.startsWith("text/html") &&
			!result.response.headers.has("Cache-Control")
		) {
			result.response.headers.set("Cache-Control", "private, no-store");
		}

		for (const [name, value] of Object.entries(headers)) {
			// Never override a header a handler set deliberately.
			if (!result.response.headers.has(name)) {
				result.response.headers.set(name, value);
			}
		}

		return result;
	},
);

export const startInstance = createStart(() => ({
	requestMiddleware: [sentryGlobalRequestMiddleware, securityHeadersMiddleware],
	functionMiddleware: [sentryGlobalFunctionMiddleware],
}));
