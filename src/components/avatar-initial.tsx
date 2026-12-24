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
				"font-ui font-semibold pt-px",
				large ? "text-2xl/none" : "text-base/none",
				className,
			)}
		>
			{initialFromName(name)}
		</AvatarFallback>
	);
}
