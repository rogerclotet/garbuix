import { AvatarFallback } from "@/components/ui/avatar";
import {
	type AvatarColor,
	automaticAvatarColor,
	avatarColors,
} from "@/lib/avatar-color";
import { initialFromName } from "@/lib/user-profile";
import { cn } from "@/lib/utils";

export function AvatarInitial({
	name,
	seed,
	color,
	large = false,
}: {
	name: string;
	seed: string;
	color?: AvatarColor | null;
	large?: boolean;
}) {
	const { className } = avatarColors[color ?? automaticAvatarColor(seed)];
	return (
		<AvatarFallback
			className={cn(
				"font-sans font-bold leading-none",
				large ? "text-3xl" : "text-xl",
				className,
			)}
		>
			{/* Center Nunito’s capitals within the circle at both sizes. */}
			<span className="translate-y-[0.05em]">{initialFromName(name)}</span>
		</AvatarFallback>
	);
}
