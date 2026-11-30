import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { isAdmin } from "@/lib/admin-access.server";
import {
	nameHistoryCursorSchema,
	readDisplayNameHistory,
} from "@/lib/display-name-history.server";
import { getAuthSession } from "@/lib/puzzle-service.server";

export const getDisplayNameHistory = createServerFn({ method: "POST" })
	.validator(z.object({ cursor: nameHistoryCursorSchema.optional() }))
	.handler(async ({ data }) => {
		setResponseHeader("Cache-Control", "private, no-store");
		const session = await getAuthSession();
		if (!isAdmin(session?.user)) {
			return null;
		}
		return readDisplayNameHistory(data.cursor);
	});
