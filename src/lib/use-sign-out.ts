import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { forgetCachedPages } from "@/lib/page-cache";
import type { useActiveSessionUser } from "@/lib/use-active-session-user";
import {
	GAME_PATHS,
	useRenderedGame,
	useRenderedPathname,
} from "@/lib/use-rendered-route";

export function useSignOut(
	session: ReturnType<typeof useActiveSessionUser>["session"],
) {
	const [signingOut, setSigningOut] = useState(false);
	const router = useRouter();
	const game = useRenderedGame();
	const pathname = useRenderedPathname();
	const handleSignOut = async () => {
		setSigningOut(true);
		try {
			const result = await authClient.signOut();
			if (result.error) {
				toast.error("No s'ha pogut tancar la sessió. Torna-ho a provar.");
				return;
			}
			await forgetCachedPages().catch((error: unknown) => {
				console.warn("Could not forget cached pages", error);
			});
			await session.refetch();
			await router.invalidate({ sync: true });
			if (pathname !== GAME_PATHS[game])
				await router.navigate({ to: GAME_PATHS[game] });
		} catch {
			toast.error("No s'ha pogut tancar la sessió. Torna-ho a provar.");
		} finally {
			setSigningOut(false);
		}
	};

	return { signingOut, handleSignOut };
}
