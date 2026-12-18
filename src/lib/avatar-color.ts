import { z } from "zod";

// Keep this order stable so automatic colors survive releases.
export const avatarColorSchema = z.enum([
	"red",
	"orange",
	"green",
	"teal",
	"blue",
	"indigo",
	"purple",
	"pink",
]);
export type AvatarColor = z.infer<typeof avatarColorSchema>;

export const avatarColors: Record<
	AvatarColor,
	{ label: string; className: string }
> = {
	red: {
		label: "Vermell",
		className: "bg-[#f3c8bf] dark:bg-[#b98680] text-[#401b18]",
	},
	orange: {
		label: "Taronja",
		className: "bg-[#f5d6b3] dark:bg-[#c49a73] text-[#44260d]",
	},
	green: {
		label: "Verd",
		className: "bg-[#cce4bd] dark:bg-[#92ae87] text-[#183416]",
	},
	teal: {
		label: "Turquesa",
		className: "bg-[#b6e2d9] dark:bg-[#7eb2aa] text-[#0b3430]",
	},
	blue: {
		label: "Blau",
		className: "bg-[#c2dcf5] dark:bg-[#89aacc] text-[#142d48]",
	},
	indigo: {
		label: "Índigo",
		className: "bg-[#cdd0f6] dark:bg-[#9b9fce] text-[#22224a]",
	},
	purple: {
		label: "Violeta",
		className: "bg-[#e2cbf1] dark:bg-[#af95c2] text-[#352043]",
	},
	pink: {
		label: "Rosa",
		className: "bg-[#f3c9dc] dark:bg-[#c68fa9] text-[#431b31]",
	},
};

export function automaticAvatarColor(id: string): AvatarColor {
	let hash = 0;
	for (let i = 0; i < id.length; i++)
		hash = (Math.imul(31, hash) + id.charCodeAt(i)) >>> 0;
	return avatarColorSchema.options[hash % avatarColorSchema.options.length];
}
