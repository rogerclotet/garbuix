// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { getOrCreateAnonIdentity, saveAnonProfile } from "@/lib/anon-identity";
import { automaticAvatarColor, avatarColorSchema } from "@/lib/avatar-color";

afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

it("keeps automatic colors stable and within the palette", () => {
	expect(automaticAvatarColor("user:1")).toBe("green");
	expect(automaticAvatarColor("user:2")).not.toBe(
		automaticAvatarColor("user:1"),
	);
	expect(avatarColorSchema.safeParse("#ffffff").success).toBe(false);
});

it("saves a guest color independently of the name and restores the device default", async () => {
	const post = vi.fn();
	vi.stubGlobal("fetch", post);
	const { deviceId } = getOrCreateAnonIdentity();
	await saveAnonProfile("Marta", "blue");
	await saveAnonProfile("Marta", "red");
	expect(getOrCreateAnonIdentity().avatarColor).toBe("red");
	expect(JSON.parse(post.mock.lastCall?.[1].body).avatarColor).toBe("red");
	await saveAnonProfile("Marta", null);
	expect(getOrCreateAnonIdentity().avatarColor).toBeUndefined();
	expect(JSON.parse(post.mock.lastCall?.[1].body).avatarColor).toBe(
		automaticAvatarColor(deviceId),
	);
});
