import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { getInitialPuzzleFrame } from "@/lib/initial-puzzle-frame.server";
import {
	ensureMiniPuzzle,
	getMiniHistory,
	getMiniProgress,
	saveMiniProgress,
} from "@/lib/mini.server";
import { getMiniDictionary } from "@/lib/mini-dictionary.server";
import { getNextRolloverAt, getYesterdayDateKey } from "@/lib/puzzle-dates";
import { progressStateSchema } from "@/lib/puzzle-event-schemas";
import { decodeCrosswordReveals } from "@/lib/puzzle-frame";
import { getAuthSession } from "@/lib/puzzle-service.server";
import { toPuzzlePreview } from "@/lib/puzzle-snapshot";

export const getMiniPageData = createServerFn({ method: "GET" }).handler(
	async () => {
		setResponseHeader("Cache-Control", "private, no-store");
		const [row, session] = await Promise.all([
			ensureMiniPuzzle(),
			getAuthSession(),
		]);
		// Hydrate saved boards too, without changing their answers or capsule salts.
		const puzzle = {
			...row.publicSnapshotJson,
			...getMiniDictionary(row.publicSnapshotJson.letters),
		};
		const userId = session?.user.id ?? null;
		const progress = session
			? await getMiniProgress(session.user.id, row.id)
			: null;
		return {
			puzzle,
			progress,
			userId,
			initialFrame: await getInitialPuzzleFrame({
				puzzle,
				progress,
				userId,
				decode: decodeCrosswordReveals,
			}),
			rolloverAt: getNextRolloverAt().toISOString(),
		};
	},
);

export const syncMiniProgress = createServerFn({ method: "POST" })
	.validator(progressStateSchema)
	.handler(async ({ data }) => {
		const session = await getAuthSession();
		if (!session) throw new Error("Unauthorized");
		return saveMiniProgress(session.user.id, data);
	});

export const getMiniHistoryData = createServerFn({ method: "GET" }).handler(
	async () => {
		const [yesterday, session] = await Promise.all([
			ensureMiniPuzzle(getYesterdayDateKey()),
			getAuthSession(),
		]);
		const entries = session ? await getMiniHistory(session.user.id) : [];
		return {
			userId: session?.user.id ?? null,
			entries,
			yesterdayPuzzle: {
				dateKey: yesterday.dateKey,
				preview: toPuzzlePreview({
					publicSnapshot: yesterday.publicSnapshotJson,
					privateSnapshot: yesterday.privateSnapshotJson,
				}),
			},
		};
	},
);
