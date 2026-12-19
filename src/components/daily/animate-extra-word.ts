import { WORDS_PER_BONUS_CLUE } from "@/lib/puzzle-types";

export function animateExtraWord(fill: HTMLDivElement, count: number) {
	const word = document.querySelector<HTMLElement>(
		'[data-feedback-kind="valid_but_not_in_puzzle"] [data-slot="submitted-word"]',
	);
	const text = word?.firstChild;
	const meter = fill.parentElement;
	if (
		!word ||
		!(text instanceof Text) ||
		!meter ||
		!fill.animate ||
		window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
	)
		return;

	const bounds = meter.getBoundingClientRect();
	const source = word.getBoundingClientRect();
	if (!bounds.width || !source.width) return;
	const step = bounds.width / WORDS_PER_BONUS_CLUE;
	const start = (count - 1) % WORDS_PER_BONUS_CLUE;
	const style = getComputedStyle(word);
	const range = document.createRange();
	const letters = Array.from(text.data);
	let offset = 0;
	const flights = letters.map((letter, index) => {
		range.setStart(text, offset);
		offset += letter.length;
		range.setEnd(text, offset);
		const rect = range.getBoundingClientRect();
		const fraction = (index + 1) / letters.length;
		const x =
			bounds.left + step * (start + fraction) - rect.left - rect.width / 2;
		const y = bounds.top + bounds.height / 2 - rect.top - rect.height / 2;
		return { letter, rect, x, y, fraction };
	});

	const layer = document.createElement("div");
	layer.setAttribute("aria-hidden", "true");
	layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60";
	layer.style.font = style.font;
	layer.style.color = style.color;
	layer.style.textTransform = style.textTransform;
	document.body.append(layer);
	const hideSource = word.animate([{ opacity: 0 }, { opacity: 0 }], {
		duration: 910,
		fill: "forwards",
	});
	for (const { letter, rect, x, y, fraction } of flights) {
		const glyph = document.createElement("span");
		glyph.textContent = letter;
		glyph.style.cssText = `position:absolute;left:${rect.left}px;top:${rect.top}px;line-height:${rect.height}px`;
		layer.append(glyph);
		glyph.animate(
			[
				{ transform: "translate(0,0)", opacity: 1 },
				{
					transform: `translate(${x * 0.35}px,${y * 0.55}px) scale(.9)`,
					opacity: 1,
					offset: 0.55,
				},
				{ transform: `translate(${x}px,${y}px) scale(.35)`, opacity: 0 },
			],
			{
				duration: 480,
				delay: fraction * 320,
				easing: "ease-in-out",
				fill: "both",
			},
		);
	}
	const end = ((start + 1) * 100) / WORDS_PER_BONUS_CLUE;
	const animation = fill.animate(
		[
			{ width: `${(start * 100) / WORDS_PER_BONUS_CLUE}%` },
			{ width: `${end}%`, offset: 0.75 },
			{ width: `${end === 100 ? 0 : end}%` },
		],
		{ duration: 520, delay: 390, fill: "backwards" },
	);
	animation.onfinish = () => layer.remove();
	return () => {
		animation.cancel();
		hideSource.cancel();
		layer.remove();
	};
}
