import { createFileRoute } from "@tanstack/react-router";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { dailyPuzzles, puzzleWordClues, userPuzzleProgress } from "@/db/schema";
import { withAnonCookie } from "@/lib/anon-session.server";
import { validateClueText } from "@/lib/clue-fairness";
import {
	createClueRequest,
	getClueInbox,
	getClueRequest,
	getHelpGivenRecords,
	getPendingClueRequests,
	hasActiveClueRequest,
	hasHelpedRequesterForWord,
	likeClue,
	markCluesSeen,
	publishClueResponse,
	resolveOwnClueRequestsForWord,
} from "@/lib/clue-request.server";
import {
	type ClueRequestParticipant,
	resolveClueRequestParticipant,
} from "@/lib/clue-request-participant.server";
import {
	clueRequestsChannel,
	clueResponsesChannel,
} from "@/lib/clue-request-types";
import { db } from "@/lib/db";
import { isPlayableDateKey } from "@/lib/puzzle-dates";
import {
	addPeerClueWordIds,
	getUserPuzzleProgressData,
	incrementCluesGivenCount,
	publishLeaderboardForUser,
} from "@/lib/puzzle-service.server";
import {
	consumeRateLimit,
	getClientAddress,
	tooManyRequests,
} from "@/lib/rate-limit.server";
import { isRedisConfigured } from "@/lib/redis.server";
import { createRedisSseStream } from "@/lib/redis-sse.server";
import { trackBackgroundTask } from "@/lib/shutdown.server";

export const Route = createFileRoute("/api/clue-requests/$")({
	server: {
		handlers: {
			GET: ({ request }) => handleGet(request),
			POST: ({ request }) => handlePost(request),
		},
	},
});

type ParsedPath =
	| { kind: "stream"; dateKey: string }
	| { kind: "inbox"; dateKey: string }
	| { kind: "request"; dateKey: string }
	| { kind: "respond"; dateKey: string }
	| { kind: "resolve"; dateKey: string }
	| { kind: "like"; dateKey: string }
	| { kind: "seen"; dateKey: string }
	| { kind: "unknown" };

function parsePath(pathname: string): ParsedPath {
	const segments = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
	const prefixIndex = segments.indexOf("clue-requests");
	if (prefixIndex === -1) {
		return { kind: "unknown" };
	}
	const rest = segments.slice(prefixIndex + 1);
	const dateKey = rest[0];
	if (!dateKey || rest.length !== 2) {
		return { kind: "unknown" };
	}
	if (rest[1] === "stream") return { kind: "stream", dateKey };
	if (rest[1] === "inbox") return { kind: "inbox", dateKey };
	if (rest[1] === "request") return { kind: "request", dateKey };
	if (rest[1] === "respond") return { kind: "respond", dateKey };
	if (rest[1] === "resolve") return { kind: "resolve", dateKey };
	if (rest[1] === "like") return { kind: "like", dateKey };
	if (rest[1] === "seen") return { kind: "seen", dateKey };
	return { kind: "unknown" };
}

function isValidDateKey(dateKey: string): boolean {
	return isPlayableDateKey(dateKey);
}

// Only the display name is client-set; identity comes from the signed guest
// cookie (see resolveClueRequestParticipant).
const anonAuthFields = {
	name: z.string().min(1).max(48).optional(),
};

async function handleGet(request: Request) {
	const url = new URL(request.url);
	const parsed = parsePath(url.pathname);
	if (
		(parsed.kind !== "stream" && parsed.kind !== "inbox") ||
		!isValidDateKey(parsed.dateKey)
	) {
		return new Response("Not Found", { status: 404 });
	}
	const participant = await resolveClueRequestParticipant(request);
	if (!participant) {
		return new Response("Unauthorized", { status: 401 });
	}
	// Polling fallback for both directions, in case the live SSE event is dropped
	// (e.g. a proxy buffering the open stream in production): clues delivered to
	// the asker, plus the pending requests this user could still answer. Requests
	// exclude the viewer's own — same shape the SSE snapshot ships — so the client
	// can reconcile them and recover a missed "request" (or "resolved") event.
	if (parsed.kind === "inbox") {
		const [responses, pending, helpGiven] = await Promise.all([
			getClueInbox(participant.id, parsed.dateKey),
			getPendingClueRequests(parsed.dateKey),
			getHelpGivenRecords(participant.id, parsed.dateKey),
		]);
		const requests = pending.filter((r) => r.requesterId !== participant.id);
		return withAnonCookie(
			Response.json(
				{ responses, requests, helpGiven, participantId: participant.id },
				{ headers: { "Cache-Control": "no-store" } },
			),
			participant.setCookie ?? null,
		);
	}
	return withAnonCookie(
		openSseStream(parsed.dateKey, participant.id),
		participant.setCookie ?? null,
	);
}

const requestSchema = z.object({
	wordId: z.number().int().min(0),
	// Whether the asker had already unlocked this word's AI clue via a self-serve
	// hint, so responders can be told copying that same clue back adds nothing.
	hasAiClue: z.boolean().optional().default(false),
	...anonAuthFields,
});

const respondSchema = z.object({
	requestId: z.string().min(1).max(128),
	text: z.string().min(1).max(280),
	...anonAuthFields,
});

const resolveSchema = z.object({
	wordId: z.number().int().min(0),
	...anonAuthFields,
});

// A whole day's inbox holds at most one clue per word, so this bounds a batch
// well above any real puzzle.
const seenSchema = z.object({
	clues: z
		.array(
			z.object({
				wordId: z.number().int().min(0),
				at: z.string().min(1).max(64),
			}),
		)
		.min(1)
		.max(64),
	...anonAuthFields,
});

type PostKind = "request" | "respond" | "resolve" | "seen" | "like";

function isPostKind(kind: ParsedPath["kind"]): kind is PostKind {
	return (
		kind === "request" ||
		kind === "respond" ||
		kind === "resolve" ||
		kind === "like" ||
		kind === "seen"
	);
}

async function handlePost(request: Request) {
	const url = new URL(request.url);
	const parsed = parsePath(url.pathname);
	if (
		parsed.kind === "unknown" ||
		!isPostKind(parsed.kind) ||
		!isValidDateKey(parsed.dateKey)
	) {
		return new Response("Not Found", { status: 404 });
	}
	const kind = parsed.kind;
	const dateKey = parsed.dateKey;

	let raw: unknown;
	try {
		raw = await request.json();
	} catch {
		return new Response("Invalid body", { status: 400 });
	}

	const participant = await resolveClueRequestParticipant(
		request,
		raw as {
			name?: string;
		},
	);
	if (!participant) {
		return new Response("Unauthorized", { status: 401 });
	}

	// Asking for and answering clues are deliberate, occasional actions, so the
	// hourly budgets sit far above real play while capping how much text one
	// player can push into other players' games. The address bucket catches a
	// caller cycling guest cookies for a fresh budget.
	const rateLimit = await enforceClueRateLimit(request, participant, kind);
	if (rateLimit) {
		return rateLimit;
	}

	const response = await dispatchPost(kind, dateKey, participant, raw);

	return withAnonCookie(response, participant.setCookie ?? null);
}

function dispatchPost(
	kind: PostKind,
	dateKey: string,
	participant: ClueRequestParticipant,
	raw: unknown,
): Promise<Response> {
	switch (kind) {
		case "request":
			return handleCreateRequest(dateKey, participant, raw);
		case "respond":
			return handleRespond(dateKey, participant, raw);
		case "resolve":
			return handleResolve(dateKey, participant, raw);
		case "like":
			return handleLike(dateKey, participant, raw);
		case "seen":
			return handleSeen(dateKey, participant, raw);
	}
}

const CLUE_RATE_LIMITS: Record<
	PostKind,
	{ limit: number; windowSeconds: number }
> = {
	request: { limit: 30, windowSeconds: 60 * 60 },
	respond: { limit: 40, windowSeconds: 60 * 60 },
	resolve: { limit: 200, windowSeconds: 60 * 60 },
	like: { limit: 60, windowSeconds: 60 * 60 },
	// One call per batch of clues shown, per device.
	seen: { limit: 200, windowSeconds: 60 * 60 },
};

async function enforceClueRateLimit(
	request: Request,
	participant: ClueRequestParticipant,
	kind: PostKind,
): Promise<Response | null> {
	const { limit, windowSeconds } = CLUE_RATE_LIMITS[kind];
	const results = await Promise.all([
		consumeRateLimit({
			key: `clue:${kind}:${participant.id}`,
			limit,
			windowSeconds,
		}),
		consumeRateLimit({
			key: `clue:${kind}:ip:${getClientAddress(request)}`,
			limit: limit * 5,
			windowSeconds,
		}),
	]);

	const exceeded = results.find((result) => !result.allowed);
	return exceeded ? tooManyRequests(exceeded) : null;
}

async function handleCreateRequest(
	dateKey: string,
	participant: ClueRequestParticipant,
	raw: unknown,
) {
	const result = requestSchema.safeParse(raw);
	if (!result.success) {
		return new Response("Invalid body", { status: 400 });
	}
	const { wordId, hasAiClue } = result.data;

	const puzzle = await db.query.dailyPuzzles.findFirst({
		where: eq(dailyPuzzles.dateKey, dateKey),
	});
	if (!puzzle) {
		return new Response("Not Found", { status: 404 });
	}

	const slot = puzzle.publicSnapshotJson.wordSlots.find((s) => s.id === wordId);
	if (!slot) {
		return new Response("Unknown word", { status: 400 });
	}

	if (participant.kind === "user") {
		const progress = await db.query.userPuzzleProgress.findFirst({
			where: and(
				eq(userPuzzleProgress.puzzleId, puzzle.id),
				eq(userPuzzleProgress.userId, participant.id),
			),
		});
		if (progress?.guessedWordIds.includes(wordId)) {
			return new Response("Already found", { status: 409 });
		}
	}

	if (await hasActiveClueRequest(dateKey, participant.id, wordId)) {
		return Response.json({ created: false, reason: "duplicate" });
	}

	const created = await createClueRequest({
		dateKey,
		puzzleId: puzzle.id,
		wordId,
		wordLength: slot.length,
		requesterId: participant.id,
		requesterName: participant.name,
		requesterHasAiClue: hasAiClue,
	});

	return Response.json({ created: Boolean(created) });
}

async function handleRespond(
	dateKey: string,
	participant: ClueRequestParticipant,
	raw: unknown,
) {
	const result = respondSchema.safeParse(raw);
	if (!result.success) {
		return new Response("Invalid body", { status: 400 });
	}
	const { requestId, text } = result.data;

	const clueRequest = await getClueRequest(dateKey, requestId);
	if (!clueRequest) {
		// The request is gone: the asker found the word (or otherwise resolved it
		// themselves), or it simply expired. In every case the asker no longer needs
		// this clue, so accept it silently and report success — surfacing an error
		// here only confuses a responder who did nothing wrong. Nothing is delivered
		// since there's no one waiting.
		return Response.json({ delivered: true });
	}

	// A player can't answer their own request.
	if (clueRequest.requesterId === participant.id) {
		return new Response("Cannot answer own request", { status: 400 });
	}

	if (
		await hasHelpedRequesterForWord({
			responderId: participant.id,
			dateKey,
			requesterId: clueRequest.requesterId,
			wordId: clueRequest.wordId,
		})
	) {
		return Response.json(
			{ delivered: false, reason: "already_helped" },
			{ status: 409 },
		);
	}

	const puzzle = await db.query.dailyPuzzles.findFirst({
		where: eq(dailyPuzzles.id, clueRequest.puzzleId),
		with: {
			wordClues: {
				columns: { sonnetClue: true },
				where: eq(puzzleWordClues.wordId, clueRequest.wordId),
			},
		},
	});
	if (!puzzle) {
		return new Response("Not Found", { status: 404 });
	}

	const privateWord = puzzle.privateSnapshotJson.wordSlots.find(
		(s) => s.id === clueRequest.wordId,
	);
	if (!privateWord) {
		return new Response("Unknown word", { status: 400 });
	}

	const fairness = validateClueText(text, privateWord.normalizedWord);
	if (!fairness.ok) {
		return Response.json(
			{ delivered: false, reason: fairness.reason },
			{ status: 422 },
		);
	}

	await publishClueResponse({
		request: clueRequest,
		descriptiveClue: puzzle.wordClues[0]?.sonnetClue,
		text,
		responderName: participant.name,
		responderId: participant.id,
	});
	// Leave the request open: other players can still send the asker a clue for
	// the same word. Only the asker resolving it (found the word) closes it out.

	// Credits the responder's lifetime "clues given" profile stat. Anonymous
	// responders (device-id only) have no user row to credit.
	if (participant.kind === "user") {
		incrementCluesGivenCount(participant.id).catch((error) => {
			console.warn(
				"[clue-request] failed to increment clues given count",
				error,
			);
		});
	}

	// The inbox expires after a day; history keeps the asker's clue total from
	// this copy. Anonymous askers have no progress row, so this is a no-op.
	try {
		await addPeerClueWordIds({
			userId: clueRequest.requesterId,
			puzzleId: clueRequest.puzzleId,
			wordIds: [clueRequest.wordId],
		});
	} catch (error) {
		console.warn("[clue-request] failed to record delivered clue", error);
	}

	// A delivered clue raises the asker's clue count immediately (see
	// publishLeaderboardForUser), which can change the standings on its own even
	// though wordsFound didn't move. Republish so the leaderboard reflects it
	// right away instead of waiting for the asker's next progress sync. Only
	// signed-in askers have a leaderboard-tracked progress row; anon requester ids
	// never match one, so this is a no-op for them.
	trackBackgroundTask(
		republishLeaderboardForClueRecipient(
			dateKey,
			clueRequest.puzzleId,
			clueRequest.requesterId,
		),
	);

	return Response.json({ delivered: true });
}

async function republishLeaderboardForClueRecipient(
	dateKey: string,
	puzzleId: string,
	requesterId: string,
): Promise<void> {
	try {
		const puzzle = await db.query.dailyPuzzles.findFirst({
			where: eq(dailyPuzzles.id, puzzleId),
			columns: { wordCount: true },
		});
		const progress = await getUserPuzzleProgressData(puzzleId, requesterId);
		if (!puzzle || !progress) return;

		await publishLeaderboardForUser({
			dateKey,
			userId: requesterId,
			puzzleId,
			wordsFound: progress.guessedWordIds.length,
			totalWords: puzzle.wordCount,
			freeCluesUsed: progress.hintsUsed,
			tryCount: progress.guessCount,
			completedAt: progress.completedAt,
			previousWordsFound: progress.guessedWordIds.length,
			previousCompletedAt: progress.completedAt,
		});
	} catch (error) {
		console.warn(
			"[clue-request] failed to republish leaderboard after delivery",
			error,
		);
	}
}

async function handleResolve(
	dateKey: string,
	participant: ClueRequestParticipant,
	raw: unknown,
) {
	const result = resolveSchema.safeParse(raw);
	if (!result.success) {
		return new Response("Invalid body", { status: 400 });
	}
	// Only the asker can resolve their own request (e.g. they found the word).
	await resolveOwnClueRequestsForWord({
		dateKey,
		requesterId: participant.id,
		wordId: result.data.wordId,
	});
	return Response.json({ resolved: true });
}

// Only touches the caller's own seen-set, keyed by their authenticated id, so a
// bogus entry can at most hide a notification from themselves.
async function handleSeen(
	dateKey: string,
	participant: ClueRequestParticipant,
	raw: unknown,
) {
	const result = seenSchema.safeParse(raw);
	if (!result.success) {
		return new Response("Invalid body", { status: 400 });
	}
	await markCluesSeen(participant.id, dateKey, result.data.clues);
	return Response.json({ ok: true });
}

async function handleLike(
	dateKey: string,
	participant: ClueRequestParticipant,
	raw: unknown,
) {
	const result = z.object({ deliveryId: z.string().uuid() }).safeParse(raw);
	if (!result.success) return new Response("Invalid body", { status: 400 });
	const ok = await likeClue(participant.id, dateKey, result.data.deliveryId);
	return Response.json({ ok }, { status: ok ? 200 : 404 });
}

function openSseStream(dateKey: string, userId: string): Response {
	if (!isRedisConfigured()) {
		const emptyStream = new ReadableStream({
			start(controller) {
				const encoder = new TextEncoder();
				controller.enqueue(
					encoder.encode(
						`event: snapshot\ndata: ${JSON.stringify({ dateKey, requests: [] })}\n\n`,
					),
				);
				controller.close();
			},
		});
		return new Response(emptyStream, { headers: sseHeaders() });
	}

	const stream = createRedisSseStream({
		channels: [
			clueRequestsChannel(dateKey),
			clueResponsesChannel(userId, dateKey),
		],
		event: "message",
		snapshot: async () => {
			const [pending, responses, helpGiven] = await Promise.all([
				getPendingClueRequests(dateKey),
				getClueInbox(userId, dateKey),
				getHelpGivenRecords(userId, dateKey),
			]);
			// Replay delivered clues and the viewer's own pending requests so a
			// reconnect restores both the inbox and the waiting-for-help state.
			return {
				dateKey,
				requests: pending.filter((r) => r.requesterId !== userId),
				ownRequests: pending.filter((r) => r.requesterId === userId),
				responses,
				helpGiven,
				participantId: userId,
			};
		},
		fallbackSnapshot: { dateKey, requests: [], responses: [] },
		logPrefix: "[clue-request:sse]",
	});

	return new Response(stream, { headers: sseHeaders() });
}

function sseHeaders(): HeadersInit {
	return {
		"Content-Type": "text/event-stream; charset=utf-8",
		"Cache-Control": "no-cache, no-transform",
		Connection: "keep-alive",
		"X-Accel-Buffering": "no",
	};
}
