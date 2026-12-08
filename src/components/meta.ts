import type { AnyRouteMatch } from "@tanstack/react-router";
import { type GameMode, getGameForPathname } from "@/lib/use-rendered-route";

export const SITE_NAME = "Garbuix!";
export const SITE_LANGUAGE = "ca";
export const HOME_TITLE = "Mots encreuats diaris en català";
export const HOME_DESCRIPTION =
	"Resol un nou repte de mots encreuats en català cada dia amb Garbuix! Un joc de paraules gratuït, de codi obert i sense anuncis.";

const SITE_URL = "https://garbuix.app";

export const SOCIAL_CARD_SIZE = { width: 1200, height: 630 };

export const SOCIAL_CARDS = {
	regular: {
		filename: "garbuix-social.png",
		title: SITE_NAME,
		subtitle: HOME_TITLE,
	},
	mini: {
		filename: "garbuix-mini-social.png",
		title: "Garbuix mini",
		subtitle: "Mots encreuats breus en català",
	},
	syllables: {
		filename: "garbuix-sillabes-social.png",
		title: "Garbuix síl·labes",
		subtitle: "Joc de síl·labes en català",
	},
	quadrat: {
		filename: "garbuix-quadrat-social.png",
		title: "Garbuix quadrat",
		subtitle: "Joc de paraules en català",
	},
} satisfies Record<
	GameMode,
	{ filename: string; title: string; subtitle: string }
>;

export function pageHead({
	path,
	title,
	description,
	noIndex = false,
}: {
	path: `/${string}`;
	title: string;
	description: string;
	noIndex?: boolean;
}) {
	const url = `${SITE_URL}${path}`;
	const card = SOCIAL_CARDS[getGameForPathname(path)];
	const shareImage = `${SITE_URL}/${card.filename}`;
	const shareImageAlt = `${card.title} · ${card.subtitle}`;
	const meta: NonNullable<AnyRouteMatch["meta"]> = [
		{ title },
		{ name: "description", content: description },
		{ property: "og:type", content: "website" },
		{ property: "og:site_name", content: SITE_NAME },
		{ property: "og:locale", content: "ca_ES" },
		{ property: "og:title", content: title },
		{ property: "og:description", content: description },
		{ property: "og:url", content: url },
		{ property: "og:image", content: shareImage },
		{ property: "og:image:type", content: "image/png" },
		{ property: "og:image:width", content: String(SOCIAL_CARD_SIZE.width) },
		{ property: "og:image:height", content: String(SOCIAL_CARD_SIZE.height) },
		{ property: "og:image:alt", content: shareImageAlt },
		{ name: "twitter:card", content: "summary_large_image" },
		{ name: "twitter:title", content: title },
		{ name: "twitter:description", content: description },
		{ name: "twitter:image", content: shareImage },
		{ name: "twitter:image:alt", content: shareImageAlt },
	];
	if (noIndex) meta.push({ name: "robots", content: "noindex" });
	const scripts =
		path === "/"
			? [
					{
						type: "application/ld+json",
						children: JSON.stringify({
							"@context": "https://schema.org",
							"@type": "WebSite",
							name: SITE_NAME,
							url,
							inLanguage: SITE_LANGUAGE,
						}),
					},
				]
			: undefined;
	return { meta, links: [{ rel: "canonical", href: url }], scripts };
}

export const links = [
	{
		rel: "manifest",
		href: "/manifest.json",
	},

	/* ---------- Favicon ---------- */
	{
		rel: "icon",
		type: "image/png",
		sizes: "196x196",
		href: "/icons/favicon-196.png",
	},

	/* ---------- Apple icons ---------- */
	{
		rel: "apple-touch-icon",
		sizes: "120x120",
		href: "/icons/apple-icon-120.png",
	},
	{
		rel: "apple-touch-icon",
		sizes: "152x152",
		href: "/icons/apple-icon-152.png",
	},
	{
		rel: "apple-touch-icon",
		sizes: "167x167",
		href: "/icons/apple-icon-167.png",
	},
	{
		rel: "apple-touch-icon",
		sizes: "180x180",
		href: "/icons/apple-icon-180.png",
	},
] satisfies AnyRouteMatch["links"];
