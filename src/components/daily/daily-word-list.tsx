import {
	Check,
	Circle,
	Clock3,
	Heart,
	HelpingHand,
	Info,
	Lightbulb,
	Star,
	Users,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
	ClueResponder,
	collectGivenHints,
} from "@/components/clue/clue-responder";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import type {
	ClueHelpGiven,
	ClueRequest,
	ClueResponse,
} from "@/lib/clue-request-types";
import { clueHelpGivenField, wordRowId } from "@/lib/clue-request-types";
import {
	getDisplayedSlotWord,
	getOptimotDefinitionUrl,
	getSortedWordSlots,
} from "@/lib/puzzle-helpers";
import type { PuzzleWordSlot } from "@/lib/puzzle-types";
import { type RespondResult, useClueRequests } from "@/lib/use-clue-requests";

type DailyWordListProps = {
	puzzle: { wordSlots: PuzzleWordSlot[] };
	idPrefix?: string;
	guessedWordIds: number[];
	revealedAnswers: Record<number, string>;
	cellLetters: Map<string, string>;
	clueTextsByWordId?: Record<number, string>;
	clueWordIds?: number[];
	// Found words that use every letter of the day.
	pangramWordIds?: number[];
	foundClueTextsByWordId?: Record<number, string>;
	onWordTap?: (wordId: number) => void;
	// Peer clue requests: when out of hints, let the player ask other players for
	// help on a specific unfound word.
	canRequestHelp?: boolean;
	requestedHelpWordIds?: number[];
	peerCluesByWordId?: Record<number, ClueResponse>;
	onRequestHelp?: (wordId: number) => void;
	// The other side: requests from other players this user can help with.
	incomingRequests?: ClueRequest[];
	helpGivenRecords?: ClueHelpGiven[];
	onRespondToClue?: (requestId: string, text: string) => Promise<RespondResult>;
};

export function DailyWordList({
	puzzle,
	idPrefix = "",
	guessedWordIds,
	revealedAnswers,
	cellLetters,
	clueTextsByWordId = {},
	clueWordIds = [],
	pangramWordIds = [],
	foundClueTextsByWordId = {},
	onWordTap,
	canRequestHelp = false,
	requestedHelpWordIds = [],
	peerCluesByWordId = {},
	onRequestHelp,
	incomingRequests = [],
	helpGivenRecords = [],
	onRespondToClue,
}: DailyWordListProps) {
	const { foundSlots, notFoundSlots } = getSortedWordSlots(
		puzzle.wordSlots,
		guessedWordIds,
		cellLetters,
	);
	const cluedWordIds = new Set(clueWordIds);
	const pangramWords = new Set(pangramWordIds);
	const requestedHelp = new Set(requestedHelpWordIds);
	const foundWordIds = new Set(guessedWordIds);

	const requestsByWordId = new Map<number, ClueRequest[]>();
	for (const request of incomingRequests) {
		// You can only give a useful clue for a word you've found yourself, so
		// don't surface help requests for words still unsolved on your board.
		if (!foundWordIds.has(request.wordId)) continue;
		const existing = requestsByWordId.get(request.wordId);
		if (existing) {
			// One row per asker: skip a friend already listed for this word.
			if (existing.some((r) => r.requesterId === request.requesterId)) continue;
			existing.push(request);
		} else {
			requestsByWordId.set(request.wordId, [request]);
		}
	}

	// Which request's composer is currently expanded: one at a time keeps the
	// list compact.
	const [activeRequestId, setActiveRequestId] = useState<string | null>(null);

	const helpedKeys = new Set(
		helpGivenRecords.map((record) =>
			clueHelpGivenField(record.requesterId, record.wordId),
		),
	);

	const needsHelpWordIds = new Set(
		incomingRequests
			.filter(
				(request) =>
					onRespondToClue &&
					!helpedKeys.has(
						clueHelpGivenField(request.requesterId, request.wordId),
					),
			)
			.map((request) => request.wordId),
	);
	const needsHelpSlots = foundSlots.filter((slot) =>
		needsHelpWordIds.has(slot.id),
	);
	const otherFoundSlots = foundSlots.filter(
		(slot) => !needsHelpWordIds.has(slot.id),
	);

	const respondAndRecord = (
		requestId: string,
		text: string,
	): Promise<RespondResult> => {
		if (!onRespondToClue) return Promise.resolve({ ok: false, reason: null });
		return onRespondToClue(requestId, text);
	};

	// "Ajuda" buttons and "Has ajudat" confirmations share one list and one row
	// height, so a word mixing both keeps its rows evenly spaced.
	const helpRowClassName =
		"flex min-h-11 max-w-full w-fit items-center gap-1.5 py-1.5 text-left text-sm font-ui lg:min-h-8";

	const renderHelpRows = (wordId: number) => {
		// Open requests come first so the actionable rows sit together above the
		// ones already answered.
		const openRequests = onRespondToClue
			? (requestsByWordId.get(wordId) ?? []).filter(
					(request) =>
						!helpedKeys.has(
							clueHelpGivenField(request.requesterId, request.wordId),
						),
				)
			: [];
		const helpedForWord = helpGivenRecords.filter(
			(record) => record.wordId === wordId,
		);
		if (openRequests.length === 0 && helpedForWord.length === 0) return null;
		const clueText = foundClueTextsByWordId[wordId] ?? null;
		const givenHints = collectGivenHints(helpGivenRecords, wordId, clueText);

		return (
			<div className="mt-1 flex min-w-0 flex-col pl-7">
				{openRequests.map((request) => (
					// The composer slides down from under its "Ajuda X" row, which
					// stays put and closes it again when tapped.
					<Reveal
						key={request.id}
						open={activeRequestId === request.id}
						onOpenChange={(open) =>
							setActiveRequestId(open ? request.id : null)
						}
						trigger={
							<Button
								type="button"
								variant="text"
								size="sm"
								className={`${helpRowClassName} h-auto justify-start border-0 px-0 font-normal whitespace-normal text-primary`}
							>
								<HelpingHand className="size-3.5" />
								Ajuda {request.requesterName}
							</Button>
						}
					>
						<ClueResponder
							request={request}
							clueText={clueText}
							givenHints={givenHints}
							onRespond={respondAndRecord}
							onDone={() => setActiveRequestId(null)}
						/>
					</Reveal>
				))}
				{helpedForWord.map((record) => (
					<span
						key={clueHelpGivenField(record.requesterId, record.wordId)}
						className={`${helpRowClassName} text-muted-foreground`}
					>
						{record.liked ? (
							<Heart
								role="img"
								aria-label="Ha agraït la pista"
								className="size-3.5 shrink-0 fill-current"
							/>
						) : (
							<Check className="size-3.5 shrink-0" />
						)}
						Has ajudat {record.requesterName}
					</span>
				))}
			</div>
		);
	};

	const renderClueLine = (clueText: string, tone: "muted" | "foreground") => (
		<span
			className={`block min-w-0 pl-7 text-sm leading-relaxed wrap-anywhere font-ui ${
				tone === "foreground" ? "text-foreground" : "text-muted-foreground"
			}`}
		>
			{clueText}
		</span>
	);

	const pangramTooltip = "Pangrama: fa servir totes les lletres";

	const renderFoundSlot = (slot: PuzzleWordSlot) => {
		const foundClueText = foundClueTextsByWordId[slot.id];
		const isPangramWord = pangramWords.has(slot.id);

		return (
			<div
				key={slot.id}
				id={`${idPrefix}${wordRowId(slot.id)}`}
				className="flex min-w-0 flex-col border-b border-border/60 py-2 pl-2 scroll-mt-4"
			>
				<div className="flex min-h-11 items-center gap-2">
					<Check className="size-5 shrink-0 text-primary" aria-hidden="true" />
					<span className="min-w-0 font-semibold text-foreground tracking-wider wrap-anywhere">
						{revealedAnswers[slot.id]?.toUpperCase()}
					</span>
					{isPangramWord ? (
						<span
							role="img"
							aria-label={pangramTooltip}
							title={pangramTooltip}
							className="shrink-0 text-foreground/60"
						>
							<Star className="size-3.5 fill-current" aria-hidden="true" />
						</span>
					) : null}
					<a
						href={getOptimotDefinitionUrl(revealedAnswers[slot.id] ?? "")}
						target="_blank"
						rel="noopener noreferrer"
						className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring lg:size-9"
						aria-label={`Consulta la definició de ${revealedAnswers[slot.id]?.toUpperCase() ?? ""} a l'Optimot`}
						title="Consulta la definició a l'Optimot"
					>
						<Info className="size-4" />
					</a>
					<span className="shrink-0 text-xs text-muted-foreground font-ui">
						{slot.length} lletres
					</span>
				</div>
				{foundClueText ? renderClueLine(foundClueText, "muted") : null}
				{peerCluesByWordId[slot.id] && (
					<PeerClue
						key={peerCluesByWordId[slot.id].deliveryId}
						clue={peerCluesByWordId[slot.id]}
					/>
				)}
				{renderHelpRows(slot.id)}
			</div>
		);
	};

	return (
		<div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1">
			<h3 className="mb-4 shrink-0 puzzle-heading">Paraules</h3>
			<div className="min-w-0 px-1 pb-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
				{notFoundSlots.length > 0 ? (
					<h4 className="mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wider text-muted-foreground font-ui">
						Per descobrir{" "}
						<span className="tabular-nums">{notFoundSlots.length}</span>
					</h4>
				) : null}
				{notFoundSlots.map((slot) => {
					const clueText = clueTextsByWordId[slot.id];
					const peerClue = peerCluesByWordId[slot.id];
					const hasIncoming = requestsByWordId.has(slot.id);
					const isHighlighted =
						cluedWordIds.has(slot.id) || Boolean(peerClue) || hasIncoming;
					const isWaitingForHelp = requestedHelp.has(slot.id) && !peerClue;

					return (
						<div
							key={slot.id}
							id={`${idPrefix}${wordRowId(slot.id)}`}
							className={`relative flex min-w-0 flex-col border-b border-border/60 py-2 pl-2 scroll-mt-4 ${
								isHighlighted ? "word-clue-marker" : ""
							}`}
						>
							<button
								type="button"
								onClick={() => onWordTap?.(slot.id)}
								className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-sm text-left cursor-pointer transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
							>
								<span
									className={`flex size-5 shrink-0 items-center justify-center ${isHighlighted ? "text-primary" : "text-muted-foreground"}`}
									aria-hidden="true"
								>
									{peerClue ? (
										<Users className="size-4" />
									) : cluedWordIds.has(slot.id) ? (
										<Lightbulb className="size-4" />
									) : isWaitingForHelp ? (
										<Clock3 className="size-4" />
									) : (
										<Circle className="size-2" />
									)}
								</span>
								<span className="min-w-0 font-bold tracking-[0.3em] wrap-anywhere">
									{getDisplayedSlotWord(slot, cellLetters)}
								</span>
								<span className="ml-auto shrink-0 text-xs text-muted-foreground font-ui">
									{slot.length} lletres
								</span>
							</button>
							{clueText ? renderClueLine(clueText, "muted") : null}
							{peerClue && (
								<PeerClue key={peerClue.deliveryId} clue={peerClue} />
							)}
							{canRequestHelp ? (
								<div className="pl-7">
									<Button
										type="button"
										variant="text"
										size="sm"
										className="h-auto min-h-11 max-w-full gap-1.5 py-2 text-xs whitespace-normal font-ui text-primary disabled:text-muted-foreground disabled:opacity-100 lg:min-h-9"
										disabled={isWaitingForHelp}
										onClick={() => onRequestHelp?.(slot.id)}
									>
										{isWaitingForHelp ? (
											<>
												<Clock3 className="size-3.5" />
												Esperant pista…
											</>
										) : (
											<>
												<Users className="size-3.5" />
												Demana ajuda
											</>
										)}
									</Button>
								</div>
							) : null}
						</div>
					);
				})}

				{needsHelpSlots.length > 0 ? (
					<h4
						className={`${notFoundSlots.length > 0 ? "mt-6" : ""} mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wider text-primary font-ui`}
					>
						Ajuda pendent{" "}
						<span className="tabular-nums">{needsHelpSlots.length}</span>
					</h4>
				) : null}
				{needsHelpSlots.map(renderFoundSlot)}

				{otherFoundSlots.length > 0 ? (
					<h4
						className={`${notFoundSlots.length > 0 || needsHelpSlots.length > 0 ? "mt-6" : ""} mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wider text-primary font-ui`}
					>
						Trobades{" "}
						<span className="tabular-nums">{otherFoundSlots.length}</span>
					</h4>
				) : null}
				{otherFoundSlots.map(renderFoundSlot)}
			</div>
		</div>
	);
}

function PeerClue({ clue }: { clue: ClueResponse }) {
	const { likeClue } = useClueRequests();
	const [pending, setPending] = useState(false);
	const label = clue.liked ? "Agraïda" : "Agraeix";
	return (
		<div className="pl-7 text-sm leading-relaxed wrap-anywhere font-ui">
			<span className="text-foreground">{clue.text}</span>
			<div className="mt-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
				<span>Pista de {clue.responderName}</span>
				{clue.deliveryId && (
					<button
						type="button"
						aria-label={`${label} · Pista de ${clue.responderName}`}
						disabled={pending || clue.liked}
						className="-my-1 flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm px-1 font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:no-underline disabled:text-muted-foreground"
						onClick={async () => {
							setPending(true);
							try {
								await likeClue(clue);
							} catch {
								toast.error("No s’ha pogut enviar el cor. Torna-ho a provar.");
							} finally {
								setPending(false);
							}
						}}
					>
						<Heart
							aria-hidden="true"
							className={`size-3.5 ${clue.liked ? "fill-current text-rose-500" : ""}`}
						/>
						{label}
					</button>
				)}
			</div>
		</div>
	);
}
