import { beforeEach, expect, it, vi } from "vitest";

const { getAuthSession, readDisplayNameHistory, setResponseHeader } =
	vi.hoisted(() => ({
		getAuthSession: vi.fn(),
		readDisplayNameHistory: vi.fn(),
		setResponseHeader: vi.fn(),
	}));

vi.mock("@tanstack/react-start", () => ({
	createServerFn: () => ({
		handler: (handler: unknown) => handler,
		validator: () => ({ handler: (handler: unknown) => handler }),
	}),
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader }));
vi.mock("@/lib/puzzle-service.server", () => ({ getAuthSession }));
vi.mock("@/lib/display-name-history.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("@/lib/display-name-history.server")
	>()),
	readDisplayNameHistory,
}));

import { ADMIN_EMAIL } from "@/lib/admin-access.server";
import { getDisplayNameHistory } from "@/lib/display-name-history-server-fns";

beforeEach(() => {
	vi.resetAllMocks();
});

it.each([
	null,
	{ email: "another@example.test", emailVerified: true },
	{ email: ADMIN_EMAIL, emailVerified: false },
])("keeps name history private for a session with user %j", async (user) => {
	getAuthSession.mockResolvedValue(user ? { user } : null);

	await expect(getDisplayNameHistory({ data: {} })).resolves.toBeNull();
	expect(readDisplayNameHistory).not.toHaveBeenCalled();
	expect(setResponseHeader).toHaveBeenCalledWith(
		"Cache-Control",
		"private, no-store",
	);
});

it("reads the requested page for the verified owner", async () => {
	getAuthSession.mockResolvedValue({
		user: { email: ADMIN_EMAIL.toUpperCase(), emailVerified: true },
	});
	const cursor = "1796043600000:9ae84578-9995-4a87-9c61-dd8f2cd0412c";
	const page = { entries: [], nextCursor: null };
	readDisplayNameHistory.mockResolvedValue(page);

	await expect(getDisplayNameHistory({ data: { cursor } })).resolves.toEqual(
		page,
	);
	expect(readDisplayNameHistory).toHaveBeenCalledWith(cursor);
});
