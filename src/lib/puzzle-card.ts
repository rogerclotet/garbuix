import { appScheme, quadratDarkScheme } from "@/lib/material-theme";
import {
	FIRST_QUADRAT_PUZZLE_DATE_KEY,
	formatShortPuzzleDate,
	getPuzzleNumber,
} from "@/lib/puzzle-number";
import type { PuzzleProgressState } from "@/lib/puzzle-types";
import { getQuadratCellCenter, QUADRAT_BOARD_SPAN } from "@/lib/quadrat-board";
import {
	QUADRAT_CELL_COUNT,
	type QuadratPuzzlePublic,
} from "@/lib/quadrat-types";

const CELL_SIZE = 48;
const CELL_GAP = 4;
const QUADRAT_TILE_SIZE = 60;
const PADDING = 24;
const HEADER_HEIGHT = 48;
const DOT_RADIUS = 6;
const LETTERS_TOP_GAP = 20;
const LETTER_SIZE = 48;
const LETTER_GAP = 8;
const STATS_TOP_GAP = 18;
const STATS_HEIGHT = 64;
const STATS_GAP = 8;
const STATS_RADIUS = 10;
const FOOTER_HEIGHT = 32;
const LOGO_HEIGHT = 24;
// The logo's SVG viewBox is 64×108.
const LOGO_SCALE = LOGO_HEIGHT / 108;
const LOGO_WIDTH = 64 * LOGO_SCALE;
const SHARE_FONT_FAMILY =
	"'Nunito Variable', system-ui, -apple-system, sans-serif";
// Space between the header items.
const HEADER_GAP = 16;
// Matches the app header, where the wordmark is as tall as the logo.
const WORDMARK_FONT_SIZE = 24;
const HEADER_BASELINE = 22;
// Reserve space for the full header even on narrow boards.
const MIN_CONTENT_WIDTH = 440;
// Fit taller crosswords into the square without shrinking the header or stats.
const MAX_CLASSIC_CARD_SIDE = 600;
// Bézier handle length, as a fraction of the half-side, that traces the CSS
// `corner-shape: squircle` (a superellipse with exponent 4) the board's cells
// use: it puts the curve's midpoint at 2^(-1/4) of the half-side.
const SQUIRCLE_HANDLE = 0.91;

type PuzzleCardColors = {
	background: string;
	brand: string;
	muted: string;
	border: string;
	foreground: string;
	mutedForeground: string;
};

// Always the dark theme, whatever the player's setting, so every shared image
// looks the same. Brand is the teal the dark theme uses for the logo.
function cardColors(scheme: typeof appScheme.dark | typeof quadratDarkScheme) {
	return {
		background: scheme.background,
		brand: scheme.primary,
		muted: scheme.muted,
		border: scheme.border,
		foreground: scheme.foreground,
		mutedForeground: scheme["muted-foreground"],
	};
}

export type PuzzleCardStat = { value: string; label: string };
export type PuzzleAttemptCounts = Pick<
	PuzzleProgressState,
	"guessCount" | "hintsUsed"
>;

type ClassicPuzzleCard = {
	kind: "classic";
	rows: number;
	cols: number;
	gridMask: readonly (readonly (unknown | null)[])[];
	letters: readonly string[];
	// "row,col" keys of cells the player has found; drawn filled, never with
	// their letter, so the image is safe to show to people who haven't played.
	revealedCells: ReadonlySet<string>;
	dateKey: string;
	stats: readonly PuzzleCardStat[];
};

export type QuadratStartingBoard = Pick<
	QuadratPuzzlePublic,
	"dateKey" | "letters" | "cellUses" | "connections"
>;

type QuadratPuzzleCard = {
	kind: "quadrat";
	puzzle: QuadratStartingBoard;
	stats: readonly PuzzleCardStat[];
};

export type PuzzleCardInput = ClassicPuzzleCard | QuadratPuzzleCard;

type PuzzleCardLayout = {
	side: number;
	gridLeft: number;
	gridTop: number;
	gridScale: number;
	lettersLeft: number;
	lettersTop: number;
	statsLeft: number;
	statsTop: number;
	statsWidth: number;
};

function rowWidth(count: number, size: number, gap: number): number {
	return count > 0 ? count * (size + gap) - gap : 0;
}

function layoutPuzzleCard(input: PuzzleCardInput): PuzzleCardLayout {
	const quadrat = input.kind === "quadrat";
	const quadratSize = Math.round(QUADRAT_BOARD_SPAN * QUADRAT_TILE_SIZE);
	const gridWidth = quadrat
		? quadratSize
		: rowWidth(input.cols, CELL_SIZE, CELL_GAP);
	const gridHeight = quadrat
		? quadratSize
		: rowWidth(input.rows, CELL_SIZE, CELL_GAP);
	const lettersWidth = quadrat
		? 0
		: rowWidth(input.letters.length, LETTER_SIZE, LETTER_GAP);
	const contentWidth = Math.max(MIN_CONTENT_WIDTH, gridWidth, lettersWidth);
	const lettersHeight = lettersWidth > 0 ? LETTERS_TOP_GAP + LETTER_SIZE : 0;
	const statsHeight = input.stats.length > 0 ? STATS_TOP_GAP + STATS_HEIGHT : 0;
	const frameHeight =
		2 * PADDING + HEADER_HEIGHT + lettersHeight + statsHeight + FOOTER_HEIGHT;
	const naturalSide = Math.max(
		contentWidth + 2 * PADDING,
		frameHeight + gridHeight,
	);
	const side = quadrat
		? naturalSide
		: Math.max(
				lettersWidth + 2 * PADDING,
				Math.min(naturalSide, MAX_CLASSIC_CARD_SIDE),
			);
	const gridSpace = side - frameHeight;
	const innerWidth = side - 2 * PADDING;
	const gridScale = Math.min(1, innerWidth / gridWidth, gridSpace / gridHeight);
	const gridTop =
		PADDING + HEADER_HEIGHT + (gridSpace - gridHeight * gridScale) / 2;
	const statsWidth = Math.min(contentWidth, innerWidth);

	return {
		side,
		gridLeft: (side - gridWidth * gridScale) / 2,
		gridTop,
		gridScale,
		lettersLeft: (side - lettersWidth) / 2,
		lettersTop: gridTop + gridHeight * gridScale + LETTERS_TOP_GAP,
		statsLeft: (side - statsWidth) / 2,
		statsTop: side - PADDING - FOOTER_HEIGHT - STATS_HEIGHT,
		statsWidth,
	};
}

export function buildPuzzleAttemptStats({
	guessCount,
	hintsUsed,
}: PuzzleAttemptCounts): PuzzleCardStat[] {
	return [
		{
			value: String(guessCount),
			label: guessCount === 1 ? "Intent" : "Intents",
		},
		{ value: String(hintsUsed), label: hintsUsed === 1 ? "Pista" : "Pistes" },
	];
}

export function measurePuzzleCard(input: PuzzleCardInput): {
	width: number;
	height: number;
} {
	const { side } = layoutPuzzleCard(input);
	return { width: side, height: side };
}

function roundRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + w - r, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + r);
	ctx.lineTo(x + w, y + h - r);
	ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	ctx.lineTo(x + r, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - r);
	ctx.lineTo(x, y + r);
	ctx.quadraticCurveTo(x, y, x + r, y);
	ctx.closePath();
}

function squircle(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	size: number,
) {
	const half = size / 2;
	const handle = half * SQUIRCLE_HANDLE;
	const cx = x + half;
	const cy = y + half;
	const right = x + size;
	const bottom = y + size;

	ctx.beginPath();
	ctx.moveTo(cx, y);
	ctx.bezierCurveTo(cx + handle, y, right, cy - handle, right, cy);
	ctx.bezierCurveTo(right, cy + handle, cx + handle, bottom, cx, bottom);
	ctx.bezierCurveTo(cx - handle, bottom, x, cy + handle, x, cy);
	ctx.bezierCurveTo(x, cy - handle, cx - handle, y, cx, y);
	ctx.closePath();
}

function drawLogo(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	color: string,
) {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(LOGO_SCALE, LOGO_SCALE);
	ctx.fillStyle = color;

	// 10 squircles forming a 'G' with a descender
	const positions = [
		[0, 0],
		[22, 0],
		[44, 0],
		[0, 22],
		[0, 44],
		[44, 44],
		[0, 66],
		[22, 66],
		[44, 66],
		[44, 88],
	] as const;

	for (const [sx, sy] of positions) {
		ctx.beginPath();
		ctx.moveTo(sx + 10, sy);
		ctx.bezierCurveTo(sx + 18, sy, sx + 20, sy + 2, sx + 20, sy + 10);
		ctx.bezierCurveTo(sx + 20, sy + 18, sx + 18, sy + 20, sx + 10, sy + 20);
		ctx.bezierCurveTo(sx + 2, sy + 20, sx, sy + 18, sx, sy + 10);
		ctx.bezierCurveTo(sx, sy + 2, sx + 2, sy, sx + 10, sy);
		ctx.closePath();
		ctx.fill();
	}

	ctx.restore();
}

// Days before #1 have no number, only the date.
function headerParts(input: PuzzleCardInput): string[] {
	const quadrat = input.kind === "quadrat";
	const dateKey = quadrat ? input.puzzle.dateKey : input.dateKey;
	const number = getPuzzleNumber(
		dateKey,
		quadrat ? FIRST_QUADRAT_PUZZLE_DATE_KEY : undefined,
	);
	const date = formatShortPuzzleDate(dateKey);
	return number === null ? [date] : [`#${number}`, date];
}

function drawHeader(
	ctx: CanvasRenderingContext2D,
	input: PuzzleCardInput,
	layout: PuzzleCardLayout,
	colors: PuzzleCardColors,
	fontFamily: string,
) {
	const logoX = layout.side - PADDING - LOGO_WIDTH;
	drawLogo(ctx, logoX, PADDING + 2, colors.brand);

	// Texts of different sizes share a baseline, placed so the wordmark's
	// capitals sit centred on the logo.
	const baseline = PADDING + HEADER_BASELINE;
	ctx.textBaseline = "alphabetic";
	ctx.textAlign = "left";
	ctx.font = `bold ${WORDMARK_FONT_SIZE}px ${fontFamily}`;
	const wordmark = input.kind === "quadrat" ? "Garbuix " : "Garbuix!";
	ctx.fillStyle = colors.brand;
	ctx.fillText(wordmark, PADDING, baseline);

	let x = PADDING + ctx.measureText(wordmark).width;
	if (input.kind === "quadrat") {
		ctx.fillStyle = quadratDarkScheme["quadrat-accent"];
		ctx.fillText("quadrat", x, baseline);
		x += ctx.measureText("quadrat").width;
	}
	x += HEADER_GAP;
	ctx.font = `bold 18px ${fontFamily}`;
	ctx.fillStyle = colors.foreground;
	for (const part of headerParts(input)) {
		ctx.fillText(part, x, baseline);
		x += ctx.measureText(part).width + HEADER_GAP;
	}
}

function drawRevealedCell(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	colors: PuzzleCardColors,
) {
	ctx.globalAlpha = 0.15;
	ctx.fillStyle = colors.brand;
	squircle(ctx, x, y, CELL_SIZE);
	ctx.fill();

	ctx.globalAlpha = 0.4;
	ctx.strokeStyle = colors.brand;
	ctx.lineWidth = 1.5;
	squircle(ctx, x, y, CELL_SIZE);
	ctx.stroke();

	// A dot instead of the letter keeps the image spoiler-free.
	ctx.globalAlpha = 0.55;
	ctx.fillStyle = colors.brand;
	ctx.beginPath();
	ctx.arc(x + CELL_SIZE / 2, y + CELL_SIZE / 2, DOT_RADIUS, 0, Math.PI * 2);
	ctx.fill();
	ctx.globalAlpha = 1;
}

function drawHiddenCell(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	colors: PuzzleCardColors,
) {
	ctx.fillStyle = colors.muted;
	squircle(ctx, x, y, CELL_SIZE);
	ctx.fill();

	ctx.globalAlpha = 0.5;
	ctx.strokeStyle = colors.border;
	ctx.lineWidth = 1;
	squircle(ctx, x, y, CELL_SIZE);
	ctx.stroke();
	ctx.globalAlpha = 1;
}

function drawGrid(
	ctx: CanvasRenderingContext2D,
	input: ClassicPuzzleCard,
	layout: PuzzleCardLayout,
	colors: PuzzleCardColors,
) {
	ctx.save();
	ctx.translate(layout.gridLeft, layout.gridTop);
	ctx.scale(layout.gridScale, layout.gridScale);
	for (let rowIdx = 0; rowIdx < input.rows; rowIdx++) {
		for (let colIdx = 0; colIdx < input.cols; colIdx++) {
			if (!input.gridMask[rowIdx]?.[colIdx]) continue;

			const x = colIdx * (CELL_SIZE + CELL_GAP);
			const y = rowIdx * (CELL_SIZE + CELL_GAP);
			if (input.revealedCells.has(`${rowIdx},${colIdx}`)) {
				drawRevealedCell(ctx, x, y, colors);
			} else {
				drawHiddenCell(ctx, x, y, colors);
			}
		}
	}
	ctx.restore();
}

// Styled like the board's letter keys: outlined squircles with a bold letter,
// here in the brand teal.
function drawLetters(
	ctx: CanvasRenderingContext2D,
	input: ClassicPuzzleCard,
	layout: PuzzleCardLayout,
	colors: PuzzleCardColors,
	fontFamily: string,
) {
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.font = `800 22px ${fontFamily}`;

	input.letters.forEach((letter, index) => {
		const x = layout.lettersLeft + index * (LETTER_SIZE + LETTER_GAP);
		const y = layout.lettersTop;

		ctx.fillStyle = colors.background;
		squircle(ctx, x, y, LETTER_SIZE);
		ctx.fill();

		ctx.strokeStyle = colors.border;
		ctx.lineWidth = 1.5;
		squircle(ctx, x, y, LETTER_SIZE);
		ctx.stroke();

		ctx.fillStyle = colors.brand;
		ctx.fillText(
			letter.toUpperCase(),
			x + LETTER_SIZE / 2,
			y + LETTER_SIZE / 2 + 1,
		);
	});

	ctx.textAlign = "left";
}

function drawQuadratBoard(
	ctx: CanvasRenderingContext2D,
	puzzle: QuadratStartingBoard,
	layout: PuzzleCardLayout,
	colors: PuzzleCardColors,
	fontFamily: string,
) {
	const size = QUADRAT_TILE_SIZE;
	const center = (cell: number) => {
		const { x, y } = getQuadratCellCenter(cell);
		return { x: layout.gridLeft + x * size, y: layout.gridTop + y * size };
	};

	ctx.save();
	ctx.strokeStyle = colors.border;
	ctx.lineWidth = size * 0.09;
	ctx.lineCap = "round";
	ctx.beginPath();
	for (const {
		cells: [from, to],
	} of puzzle.connections) {
		const start = center(from);
		const end = center(to);
		ctx.moveTo(start.x, start.y);
		ctx.lineTo(end.x, end.y);
	}
	ctx.stroke();
	ctx.restore();

	for (let cell = 0; cell < QUADRAT_CELL_COUNT; cell++) {
		const { x, y } = center(cell);
		squircle(ctx, x - size / 2, y - size / 2, size);
		ctx.fillStyle = colors.background;
		ctx.fill();
		ctx.strokeStyle = colors.border;
		ctx.lineWidth = 2;
		ctx.stroke();

		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = `bold 28px ${fontFamily}`;
		ctx.fillStyle = colors.foreground;
		ctx.fillText((puzzle.letters[cell] ?? "").toUpperCase(), x, y + 1);

		const uses = puzzle.cellUses[cell] ?? 0;
		if (uses > 0) {
			ctx.textAlign = "right";
			ctx.textBaseline = "top";
			ctx.font = `600 12px ${fontFamily}`;
			ctx.fillStyle = colors.mutedForeground;
			ctx.fillText(String(uses), x + size * 0.37, y - size * 0.4);
		}
	}
}

function drawStats(
	ctx: CanvasRenderingContext2D,
	input: PuzzleCardInput,
	layout: PuzzleCardLayout,
	colors: PuzzleCardColors,
	fontFamily: string,
) {
	const cardCount = input.stats.length;
	const cardWidth =
		(layout.statsWidth - STATS_GAP * (cardCount - 1)) / cardCount;
	const top = layout.statsTop;

	input.stats.forEach((item, index) => {
		const x = layout.statsLeft + index * (cardWidth + STATS_GAP);

		ctx.fillStyle = colors.muted;
		roundRect(ctx, x, top, cardWidth, STATS_HEIGHT, STATS_RADIUS);
		ctx.fill();

		ctx.globalAlpha = 0.6;
		ctx.strokeStyle = colors.border;
		ctx.lineWidth = 1;
		roundRect(ctx, x, top, cardWidth, STATS_HEIGHT, STATS_RADIUS);
		ctx.stroke();
		ctx.globalAlpha = 1;

		const centerX = x + cardWidth / 2;
		ctx.textAlign = "center";
		ctx.textBaseline = "alphabetic";

		ctx.fillStyle = colors.foreground;
		ctx.font = `600 18px ${fontFamily}, 'Apple Color Emoji', 'Segoe UI Emoji'`;
		ctx.fillText(item.value, centerX, top + 30);

		ctx.fillStyle = colors.mutedForeground;
		ctx.font = `11px ${fontFamily}`;
		ctx.fillText(item.label.toUpperCase(), centerX, top + 50);
	});

	ctx.textAlign = "left";
	ctx.textBaseline = "middle";
}

// Draws at 1 unit per CSS pixel; scale the context first for denser output.
export function drawPuzzleCard(
	ctx: CanvasRenderingContext2D,
	input: PuzzleCardInput,
	fontFamily: string,
): void {
	const colors = cardColors(
		input.kind === "quadrat" ? quadratDarkScheme : appScheme.dark,
	);
	const layout = layoutPuzzleCard(input);

	ctx.fillStyle = colors.background;
	ctx.fillRect(0, 0, layout.side, layout.side);

	drawHeader(ctx, input, layout, colors, fontFamily);
	if (input.kind === "quadrat") {
		drawQuadratBoard(ctx, input.puzzle, layout, colors, fontFamily);
	} else {
		drawGrid(ctx, input, layout, colors);
		drawLetters(ctx, input, layout, colors, fontFamily);
	}
	if (input.stats.length > 0) {
		drawStats(ctx, input, layout, colors, fontFamily);
	}

	ctx.textAlign = "center";
	ctx.textBaseline = "alphabetic";
	ctx.font = `bold 16px ${fontFamily}`;
	ctx.fillStyle = colors.brand;
	ctx.fillText("garbuix.app", layout.side / 2, layout.side - PADDING);
}

export function renderPuzzleCardCanvas(
	input: PuzzleCardInput,
): HTMLCanvasElement {
	const { width, height } = measurePuzzleCard(input);
	const dpr = Math.min(window.devicePixelRatio || 1, 3);
	const canvas = document.createElement("canvas");
	canvas.width = width * dpr;
	canvas.height = height * dpr;
	canvas.style.width = `${width}px`;
	canvas.style.height = `${height}px`;

	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas 2D context is unavailable.");
	ctx.scale(dpr, dpr);
	drawPuzzleCard(ctx, input, SHARE_FONT_FAMILY);

	return canvas;
}
