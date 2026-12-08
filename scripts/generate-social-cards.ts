import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { Logo, QuadratLogo } from "../src/components/logo";
import { SOCIAL_CARD_SIZE, SOCIAL_CARDS } from "../src/components/meta";
import type { GameMode } from "../src/lib/use-rendered-route";

const themes = {
	regular: { background: "#1c1a17", tile: "#253c36", accent: "#5ec4b0" },
	mini: { background: "#211a29", tile: "#3d2f49", accent: "#c7a3ed" },
	syllables: { background: "#291d16", tile: "#4b3020", accent: "#ffb782" },
	quadrat: { background: "#161c26", tile: "#2d384c", accent: "#a6c8ff" },
} satisfies Record<
	GameMode,
	{ background: string; tile: string; accent: string }
>;

async function generateCard(game: GameMode) {
	const { filename, title, subtitle } = SOCIAL_CARDS[game];
	const { width, height } = SOCIAL_CARD_SIZE;
	const { background, tile, accent } = themes[game];
	const logo = game === "quadrat" ? QuadratLogo : Logo;
	const svg = renderToStaticMarkup(
		createElement(
			"svg",
			{ xmlns: "http://www.w3.org/2000/svg", width, height },
			createElement("rect", { width, height, fill: background }),
			createElement("rect", {
				x: 92,
				y: 171,
				width: 288,
				height: 288,
				rx: 64,
				fill: tile,
			}),
			createElement(logo, {
				x: 139,
				y: 218,
				width: 194,
				height: 194,
				fill: accent,
			}),
			createElement(
				"g",
				{ fontFamily: "Arial, sans-serif" },
				createElement(
					"text",
					{ x: 437, y: 306, fontSize: 78, fontWeight: 700, fill: accent },
					title,
				),
				createElement(
					"text",
					{ x: 441, y: 378, fontSize: 43, fill: "#faf8f5" },
					subtitle,
				),
			),
		),
	);
	await sharp(Buffer.from(svg))
		.png()
		.toFile(fileURLToPath(new URL(`../public/${filename}`, import.meta.url)));
}

await Promise.all([
	generateCard("regular"),
	generateCard("mini"),
	generateCard("syllables"),
	generateCard("quadrat"),
]);
