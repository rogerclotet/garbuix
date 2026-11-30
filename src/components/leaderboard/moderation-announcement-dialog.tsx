import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { useSignInOpen } from "@/components/sign-in/sign-in-store";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
	hasSeenLeaderboardModeration,
	markLeaderboardModerationSeen,
} from "@/lib/puzzle-local";

export function ModerationAnnouncementDialog() {
	const [open, setOpen] = useState(false);
	const signInOpen = useSignInOpen();
	useEffect(() => {
		if (signInOpen || hasSeenLeaderboardModeration()) return;
		markLeaderboardModerationSeen();
		setOpen(true);
	}, [signInOpen]);

	return (
		<AlertDialog open={open} onOpenChange={setOpen}>
			<AlertDialogContent className="data-[size=default]:max-w-[calc(100vw-2rem)] data-[size=default]:sm:max-w-md">
				<div className="flex items-center gap-3 rounded-lg bg-primary/10 p-4 text-primary">
					<Logo className="h-10 w-6 shrink-0" aria-hidden />
					<AlertDialogTitle className="text-left text-2xl font-extrabold">
						Una classificació més justa
					</AlertDialogTitle>
				</div>
				<AlertDialogHeader>
					<AlertDialogDescription asChild>
						<div className="space-y-3 text-left">
							<p>
								Alguns resultats del Garbuix semblen obtinguts amb ajuda
								externa. Revisarem manualment els resultats sospitosos i els
								podrem amagar de la classificació del dia.
							</p>
							<p>
								Si marquem resultats d’un jugador en tres dies diferents,
								quedarà exclòs de la classificació.
							</p>
						</div>
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogAction>Entesos</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
