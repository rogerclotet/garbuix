import { Logo } from "@/components/logo";

export function PuzzleLoadingPage() {
	return (
		<div className="grid min-h-full content-center justify-items-center gap-4 px-4 pt-6 pb-10 text-center">
			<div
				aria-hidden="true"
				className="grid size-[6.375rem] place-items-center rounded-[2rem] bg-primary/10 text-primary"
			>
				<Logo className="puzzle-loading-logo h-[4.125rem] w-auto overflow-visible" />
			</div>
			<div role="status" className="max-w-xs space-y-1.5">
				<h2 className="text-balance text-xl font-extrabold leading-tight tracking-tight sm:text-2xl">
					Carregant el repte d'avui
				</h2>
				<p className="text-pretty text-sm text-muted-foreground">
					Estem preparant el tauler.
				</p>
			</div>
		</div>
	);
}
