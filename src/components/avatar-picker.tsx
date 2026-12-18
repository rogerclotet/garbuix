import { Check } from "lucide-react";
import { AvatarInitial } from "@/components/avatar-initial";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import {
	type AvatarColor,
	avatarColorSchema,
	avatarColors,
} from "@/lib/avatar-color";
import { cn } from "@/lib/utils";

export type AvatarChoice = "google" | AvatarColor | null;

type Props = {
	name: string;
	seed: string;
	googleImage?: string | null;
	value: AvatarChoice;
	disabled: boolean;
	onChange: (value: AvatarChoice) => void;
};

export function AvatarPicker({
	name,
	seed,
	googleImage,
	value,
	disabled,
	onChange,
}: Props) {
	const choices: AvatarChoice[] = [null, ...avatarColorSchema.options];
	if (googleImage) choices.unshift("google");
	return (
		<fieldset disabled={disabled} className="space-y-3">
			<legend className="font-medium">
				{googleImage ? "Avatar" : "Color de l’avatar"}
			</legend>
			<div className="grid grid-cols-[auto_repeat(4,2.25rem)] items-center justify-center justify-items-center gap-2 min-[375px]:gap-3 sm:flex sm:justify-start sm:gap-2">
				{!googleImage && (
					<Avatar className="size-12 border border-border sm:mr-1">
						<AvatarInitial
							name={name}
							seed={seed}
							color={value === "google" ? null : value}
							large
						/>
					</Avatar>
				)}
				{choices.map((choice) => {
					const color =
						choice && choice !== "google" ? avatarColors[choice] : null;
					const label =
						choice === "google" ? "Google" : (color?.label ?? "Automàtic");
					const selected = value === choice;
					return (
						<label
							key={choice ?? "auto"}
							title={label}
							className={cn(
								"relative cursor-pointer",
								choice === null && "col-start-1 row-start-2",
							)}
						>
							<input
								type="radio"
								name="avatar"
								value={choice ?? "auto"}
								className="peer sr-only"
								aria-label={label}
								checked={selected}
								onChange={() => onChange(choice)}
							/>
							<span
								className={cn(
									"flex h-9 items-center justify-center rounded-full peer-checked:ring-2 peer-checked:ring-foreground ring-offset-2 ring-offset-background peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-primary",
									color
										? ["w-9", color.className]
										: "w-23 gap-1 border text-sm max-[360px]:w-20",
								)}
							>
								{choice === "google" && googleImage && (
									<AvatarImage
										className="size-6 rounded-full max-[360px]:size-5"
										src={googleImage}
										alt=""
										referrerPolicy="no-referrer"
									/>
								)}
								{color
									? selected && <Check className="size-5" aria-hidden />
									: label}
							</span>
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}
