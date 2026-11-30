import { getTodayDateKey } from "@/lib/puzzle-dates";
import type {
	AccountPuzzleCache,
	AnonymousImportPayload,
	HistorySummaryEntry,
	PuzzleProgressState,
} from "@/lib/puzzle-types";

const ANON_PROGRESS_PREFIX = "paraules-anon-progress-v2:";
const ANON_HISTORY_KEY = "paraules-anon-history-v2";
// Guest copy of user_puzzle_progress.peer_clue_word_ids: the inbox that lists
// friend clues expires after a day, so history keeps its own record.
const ANON_PEER_CLUES_PREFIX = "garbuix-anon-peer-clues-v1:";
const ACCOUNT_CACHE_PREFIX = "paraules-account-cache-v1:";
const IMPORT_MARKER_PREFIX = "paraules-account-import-v1:";
const DEVICE_ID_KEY = "paraules-device-id-v1";
const HOW_TO_PLAY_SEEN_KEY = "paraules-how-to-play-seen-v1";
const PROFILE_PREFERENCES_TIP_SEEN_KEY =
	"paraules-profile-preferences-tip-seen-v1";
const WELCOME_SEEN_KEY = "paraules-welcome-seen-v1";
const WELCOME_POSTPONED_DATE_KEY = "garbuix-welcome-postponed-date-v1";
const QUADRAT_ANNOUNCEMENT_SEEN_KEY = "garbuix-quadrat-announcement-seen-v1";
const WORD_RULES_ANNOUNCEMENT_SEEN_KEY =
	"garbuix-word-rules-announcement-seen-v1";
const LEADERBOARD_MODERATION_SEEN_KEY =
	"garbuix-leaderboard-moderation-seen-v1";
// Re-show the welcome dialog to anonymous users periodically so they keep
// getting nudged to sign in. We store the last-shown timestamp and only
// suppress the dialog within this cooldown window.
const WELCOME_RESHOW_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function readJson<T>(key: string): T | null {
	if (typeof window === "undefined") return null;

	try {
		const raw = window.localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : null;
	} catch {
		return null;
	}
}

function writeJson(key: string, value: unknown) {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(key, JSON.stringify(value));
}

export function getAnonymousProgress(dateKey: string) {
	return readJson<PuzzleProgressState>(`${ANON_PROGRESS_PREFIX}${dateKey}`);
}

export function saveAnonymousProgress(
	dateKey: string,
	progress: PuzzleProgressState,
) {
	writeJson(`${ANON_PROGRESS_PREFIX}${dateKey}`, progress);
}

export function clearAnonymousProgress(dateKey: string) {
	if (typeof window === "undefined") return;
	window.localStorage.removeItem(`${ANON_PROGRESS_PREFIX}${dateKey}`);
}

export function getAnonymousPeerClueWordIds(dateKey: string): number[] {
	return readJson<number[]>(`${ANON_PEER_CLUES_PREFIX}${dateKey}`) ?? [];
}

// Returns the merged ids; they only ever grow, like the inbox they mirror.
export function addAnonymousPeerClueWordIds(
	dateKey: string,
	wordIds: number[],
): number[] {
	const stored = getAnonymousPeerClueWordIds(dateKey);
	const merged = [...new Set([...stored, ...wordIds])].sort((a, b) => a - b);
	if (merged.length !== stored.length) {
		writeJson(`${ANON_PEER_CLUES_PREFIX}${dateKey}`, merged);
	}
	return merged;
}

export function clearAnonymousPeerClueWordIds(dateKey: string) {
	if (typeof window === "undefined") return;
	window.localStorage.removeItem(`${ANON_PEER_CLUES_PREFIX}${dateKey}`);
}

export function getAnonymousHistoryEntries() {
	return readJson<Record<string, HistorySummaryEntry>>(ANON_HISTORY_KEY) ?? {};
}

export function saveAnonymousHistoryEntry(entry: HistorySummaryEntry) {
	const history = getAnonymousHistoryEntries();
	history[entry.dateKey] = entry;
	writeJson(ANON_HISTORY_KEY, history);
}

export function getSortedAnonymousHistoryEntries() {
	return Object.values(getAnonymousHistoryEntries()).sort((left, right) =>
		right.dateKey.localeCompare(left.dateKey),
	);
}

export function getAccountPuzzleCache(userId: string, dateKey: string) {
	return readJson<AccountPuzzleCache>(
		`${ACCOUNT_CACHE_PREFIX}${userId}:${dateKey}`,
	);
}

export function saveAccountPuzzleCache(
	userId: string,
	dateKey: string,
	cache: AccountPuzzleCache,
) {
	writeJson(`${ACCOUNT_CACHE_PREFIX}${userId}:${dateKey}`, cache);
}

export function clearAccountPuzzleCache(userId: string, dateKey: string) {
	if (typeof window === "undefined") return;
	window.localStorage.removeItem(`${ACCOUNT_CACHE_PREFIX}${userId}:${dateKey}`);
}

export function getStaleAccountCachesWithEvents(
	userId: string,
	currentDateKey: string,
) {
	if (typeof window === "undefined") return [];
	const prefix = `${ACCOUNT_CACHE_PREFIX}${userId}:`;
	const results: Array<{ dateKey: string; cache: AccountPuzzleCache }> = [];
	for (let index = 0; index < window.localStorage.length; index += 1) {
		const key = window.localStorage.key(index);
		if (!key?.startsWith(prefix)) continue;
		const dateKey = key.slice(prefix.length);
		if (dateKey === currentDateKey) continue;
		const cache = readJson<AccountPuzzleCache>(key);
		if (!cache?.queuedEvents?.length) continue;
		results.push({ dateKey, cache });
	}
	return results;
}

export function hasImportedAnonymousData(userId: string) {
	if (typeof window === "undefined") return false;
	return (
		window.localStorage.getItem(`${IMPORT_MARKER_PREFIX}${userId}`) === "1"
	);
}

export function markAnonymousDataImported(userId: string) {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(`${IMPORT_MARKER_PREFIX}${userId}`, "1");
}

export function buildAnonymousImportPayload(): AnonymousImportPayload {
	if (typeof window === "undefined") {
		return {
			historyEntries: [],
			activeProgressByDate: {},
			peerClueWordIdsByDate: {},
		};
	}

	const activeProgressByDate: Record<string, PuzzleProgressState> = {};
	const peerClueWordIdsByDate: Record<string, number[]> = {};
	for (let index = 0; index < window.localStorage.length; index += 1) {
		const key = window.localStorage.key(index);
		if (key?.startsWith(ANON_PEER_CLUES_PREFIX)) {
			const dateKey = key.slice(ANON_PEER_CLUES_PREFIX.length);
			peerClueWordIdsByDate[dateKey] = getAnonymousPeerClueWordIds(dateKey);
			continue;
		}
		if (!key?.startsWith(ANON_PROGRESS_PREFIX)) continue;
		const dateKey = key.slice(ANON_PROGRESS_PREFIX.length);
		const progress = readJson<PuzzleProgressState>(key);
		if (!progress) continue;
		activeProgressByDate[dateKey] = progress;
	}

	return {
		historyEntries: getSortedAnonymousHistoryEntries(),
		activeProgressByDate,
		peerClueWordIdsByDate,
	};
}

export function hasSeenHowToPlay(): boolean {
	if (typeof window === "undefined") return true;
	return window.localStorage.getItem(HOW_TO_PLAY_SEEN_KEY) === "1";
}

export function markHowToPlaySeen() {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(HOW_TO_PLAY_SEEN_KEY, "1");
}

export function hasSeenProfilePreferencesTip(): boolean {
	if (typeof window === "undefined") return true;
	return window.localStorage.getItem(PROFILE_PREFERENCES_TIP_SEEN_KEY) === "1";
}

export function markProfilePreferencesTipSeen() {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(PROFILE_PREFERENCES_TIP_SEEN_KEY, "1");
}

export function hasSeenWelcome(): boolean {
	if (typeof window === "undefined") return true;
	const raw = window.localStorage.getItem(WELCOME_SEEN_KEY);
	if (!raw) return false;
	// Legacy installs stored "1"; Number("1") is far enough in the past to fall
	// outside the cooldown, so those users see the refreshed dialog once more.
	const lastSeen = Number(raw);
	if (!Number.isFinite(lastSeen)) return false;
	return Date.now() - lastSeen < WELCOME_RESHOW_COOLDOWN_MS;
}

export function markWelcomeSeen() {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(WELCOME_SEEN_KEY, String(Date.now()));
}

// New players get through the tutorial and their first puzzle before anyone
// asks them to sign in: the welcome dialog waits for a visit on a later day.
export function postponeWelcomeForToday() {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(WELCOME_POSTPONED_DATE_KEY, getTodayDateKey());
}

export function isWelcomePostponedToday(): boolean {
	if (typeof window === "undefined") return false;
	return (
		window.localStorage.getItem(WELCOME_POSTPONED_DATE_KEY) ===
		getTodayDateKey()
	);
}

function hasSeenAnnouncement(key: string): boolean {
	if (typeof window === "undefined") return true;
	try {
		return window.localStorage.getItem(key) === "1";
	} catch (error) {
		// Skip announcements when we cannot remember that they have been shown.
		if (error instanceof DOMException) return true;
		throw error;
	}
}

function markAnnouncementSeen(key: string): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(key, "1");
	} catch (error) {
		// A blocked storage write must not interrupt the game.
		if (!(error instanceof DOMException)) throw error;
	}
}

export function hasSeenQuadratAnnouncement(): boolean {
	return hasSeenAnnouncement(QUADRAT_ANNOUNCEMENT_SEEN_KEY);
}

export function markQuadratAnnouncementSeen(): void {
	markAnnouncementSeen(QUADRAT_ANNOUNCEMENT_SEEN_KEY);
}

export function hasSeenLeaderboardModeration(): boolean {
	return hasSeenAnnouncement(LEADERBOARD_MODERATION_SEEN_KEY);
}

export function markLeaderboardModerationSeen(): void {
	markAnnouncementSeen(LEADERBOARD_MODERATION_SEEN_KEY);
}

export function hasSeenWordRulesAnnouncement(): boolean {
	return hasSeenAnnouncement(WORD_RULES_ANNOUNCEMENT_SEEN_KEY);
}

export function markWordRulesAnnouncementSeen(): void {
	markAnnouncementSeen(WORD_RULES_ANNOUNCEMENT_SEEN_KEY);
}

export function getDeviceId() {
	if (typeof window === "undefined") {
		return "server-device";
	}

	let deviceId = window.localStorage.getItem(DEVICE_ID_KEY);
	if (!deviceId) {
		deviceId = crypto.randomUUID();
		window.localStorage.setItem(DEVICE_ID_KEY, deviceId);
	}

	return deviceId;
}
