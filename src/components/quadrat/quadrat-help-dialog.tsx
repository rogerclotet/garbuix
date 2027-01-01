import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useDialogNavigation } from "@/lib/use-dialog-navigation";

export function QuadratHelpDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { setOpen: setTutorialOpen } = useDialogNavigation("tutorial");
	return (
		<AlertDialog open={open} onOpenChange={onOpenChange}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Com es juga a Garbuix quadrat?</AlertDialogTitle>
					<AlertDialogDescription asChild>
						<div className="space-y-3 text-left">
							<p>
								Cada dia hi ha 15 paraules amagades en un quadrat de 16 lletres.
							</p>
							<p>
								Arrossega el dit d'una lletra a una altra del costat, en
								horitzontal, vertical o diagonal, i deixa anar per comprovar la
								paraula. Han de tenir 4 lletres o més, i cada lletra només hi
								surt una vegada.
							</p>
							<p>
								També pots tocar les lletres una a una. Toca la penúltima per
								desfer o torna a tocar l’última per comprovar la paraula. Toca
								fora del tauler per esborrar-la.
							</p>
							<p>
								Amb el teclat, mou-te amb les fletxes i tria cada lletra amb la
								barra espaiadora. Prem Retrocés per desfer, Retorn per comprovar
								o Esc per esborrar.
							</p>
							<p>
								El número de cada lletra diu quantes paraules hi passen encara,
								i les línies uneixen les lletres que van juntes en alguna
								paraula. Quan en trobes una, els números baixen. Les lletres que
								arriben a zero s'apaguen.
							</p>
							<p>
								Cada dia comences amb tres pistes. Mantén premut Pista per
								llegir com és una de les paraules i veure al tauler on comença.
								Cada paraula té una pista. Quan ja tens les de totes les
								paraules que et falten, les pots tornar a veure amb Repassa
								pistes.
							</p>
							<p>
								Cada cinc paraules vàlides de fora del joc et donen una pista
								més. Les paraules extra no fan baixar els números del tauler.
							</p>
						</div>
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<Button
						variant="outline"
						onClick={() => {
							setTutorialOpen(true);
						}}
					>
						Fes el tutorial
					</Button>
					<Button onClick={() => onOpenChange(false)}>Som-hi!</Button>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
