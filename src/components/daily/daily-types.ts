import type { pollDailyPuzzleReady } from "@/lib/puzzle-server-fns";
import type { SessionUser } from "@/lib/puzzle-types";

export type DailySessionUser = SessionUser;

export type DailyData = NonNullable<
	Awaited<ReturnType<typeof pollDailyPuzzleReady>>
>;
