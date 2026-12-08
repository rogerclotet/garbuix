import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { pageHead } from "@/components/meta";

export const Route = createFileRoute("/privacitat")({
	head: () =>
		pageHead({
			path: "/privacitat",
			title: "Política de privacitat · Garbuix!",
			description:
				"Descobreix com Garbuix desa el progrés de les partides i quines dades tracta quan hi jugues.",
		}),
	component: PrivacyPage,
});

function PrivacyPage() {
	return (
		<article className="mx-auto max-w-2xl space-y-8 px-4 py-8 text-sm leading-relaxed sm:py-12">
			<header className="space-y-4 border-b border-border/40 pb-6">
				<div className="flex items-start gap-4">
					<ShieldCheck
						className="mt-1 size-8 shrink-0 text-primary"
						aria-hidden
					/>
					<p className="text-base text-muted-foreground">
						Pots jugar sense compte. Desem el progrés per poder continuar la
						partida, recollim informació tècnica limitada per corregir errors i
						comptem quanta gent juga sense saber qui és.
					</p>
				</div>
				<p className="text-xs text-muted-foreground">
					Actualitzada el 30 de novembre de 2026
				</p>
			</header>

			<section className="space-y-3" aria-labelledby="responsable">
				<h2 id="responsable" className="text-base font-semibold">
					Qui és el responsable?
				</h2>
				<p>
					Roger Clotet és el responsable del tractament de dades de Garbuix,
					Garbuix mini, Garbuix síl·labes i Garbuix quadrat. Per a qualsevol
					consulta de privacitat, escriu a{" "}
					<a href="mailto:roger@clotet.dev" className="text-link">
						roger@clotet.dev
					</a>
					.
				</p>
			</section>

			<section className="space-y-3" aria-labelledby="dades">
				<h2 id="dades" className="text-base font-semibold">
					Quines dades fem servir i per què?
				</h2>
				<ul className="list-disc space-y-3 pl-5 marker:text-primary">
					<li>
						Sense compte, el navegador desa el progrés, l'historial i les
						preferències. Un identificador de convidat permet participar en la
						classificació i intercanviar pistes.
					</li>
					<li>
						Si entres amb Google, rebem el nom, el correu electrònic, la imatge
						de perfil i els identificadors necessaris per autenticar-te. Si
						entres amb el correu, rebem l'adreça i t'hi enviem un codi d'un sol
						ús. Desem el compte, les sessions i el progrés per sincronitzar les
						partides entre dispositius. Les sessions poden incloure l'adreça IP
						i dades del navegador per gestionar l'accés.
					</li>
					<li>
						La classificació mostra el nom de jugador, l'avatar i els resultats.
						Desem els noms de jugador anteriors durant set dies per poder
						revisar els canvis de nom. Només el responsable del joc els pot
						veure. Les pistes que envies es comparteixen amb el jugador que les
						ha demanat. Evita incloure-hi dades personals.
					</li>
				</ul>
				<p>
					Tractem aquestes dades per prestar les funcions del joc que
					sol·licites, d'acord amb l'article 6.1.b del RGPD. Crear un compte és
					voluntari; sense identificar-te no podem sincronitzar les partides amb
					el teu compte.
				</p>
			</section>

			<section className="space-y-3" aria-labelledby="errors">
				<h2 id="errors" className="text-base font-semibold">
					Detecció d'errors amb GlitchTip
				</h2>
				<p>
					Fem servir una instància pròpia de GlitchTip per detectar fallades i
					reparar-les. Els informes contenen el tipus i el missatge d'error, els
					fitxers i les línies de codi afectades, la versió de l'aplicació i el
					moment de l'error. Excloem les dades del compte, les galetes, les
					capçaleres i el contingut de les peticions, i l'historial
					d'interaccions.
				</p>
				<p>
					No activem gravacions de sessió ni seguiment de comportament amb
					GlitchTip. Tot i que no afegim l'adreça IP als informes, el servei pot
					veure-la en rebre la connexió del navegador. Per això no considerem
					que aquests enviaments siguin completament anònims.
				</p>
				<p>
					La finalitat és mantenir el joc fiable i segur, sobre la base del
					nostre interès legítim, article 6.1.f del RGPD. Pots oposar-te a
					aquest tractament escrivint-nos.
				</p>
			</section>

			<section className="space-y-3" aria-labelledby="abusos">
				<h2 id="abusos" className="text-base font-semibold">
					Protecció contra abusos
				</h2>
				<p>
					Per evitar que algú saturi el servei, falsegi la classificació o abusi
					de les pistes, comptem quantes peticions fa cada adreça IP, cada
					convidat i cada compte durant un període curt. Si algú supera el
					límit, el servidor rebutja les seves peticions una estona. No fem
					servir aquests comptadors per a res més.
				</p>
				<p>
					Ho fem per mantenir el joc segur i disponible, sobre la base del
					nostre interès legítim, article 6.1.f del RGPD.
				</p>
			</section>

			<section className="space-y-3" aria-labelledby="estadistiques">
				<h2 id="estadistiques" className="text-base font-semibold">
					Estadístiques d'ús
				</h2>
				<p>
					Per saber quanta gent juga a cada joc i quantes partides s'acaben, el
					servidor anota quan comences i quan acabes la partida del dia. Si
					jugues sense connexió, ho anota quan el joc torna a estar en línia.
					Per comptar cada jugador una sola vegada al dia, calcula un codi a
					partir del compte o de l'identificador de convidat amb una clau que
					canvia cada dia i que esborrem al cap de poc més de dos dies. Si
					jugues com a convidat i després entres al compte, el compte fa servir
					el mateix codi aquell dia. No desem la relació entre el codi i el teu
					compte, de manera que no podem saber qui ets ni seguir les teves
					partides d'un dia per l'altre.
				</p>
				<p>
					A PostHog només hi enviem el joc, el dia de la partida, si l'has
					començada o acabada i aquest codi. No hi enviem el compte, el nom de
					jugador, l'adreça IP, les dades del navegador ni les paraules que
					escrius.
				</p>
				<p>
					Només fem servir aquestes dades per obtenir xifres agregades per a ús
					propi, com el nombre de jugadors de cada joc per dia. La base és el
					nostre interès legítim a entendre com es fa servir el joc per
					millorar-lo, article 6.1.f del RGPD. Com que es limita a mesurar
					l'audiència per a ús propi, no requereix el teu consentiment, d'acord
					amb l'article 22.2 de la LSSI i la guia de l'Agència Espanyola de
					Protecció de Dades sobre eines de mesura d'audiència. Pots oposar-te a
					aquest tractament escrivint-nos.
				</p>
			</section>

			<section className="space-y-3" aria-labelledby="emmagatzematge">
				<h2 id="emmagatzematge" className="text-base font-semibold">
					Galetes i emmagatzematge al dispositiu
				</h2>
				<p>
					El joc utilitza galetes de sessió i de convidat, emmagatzematge local
					i memòria cau per recordar les partides, les preferències i permetre
					el funcionament sense connexió. La galeta de convidat té una durada
					màxima de 13 mesos. No utilitzem galetes publicitàries.
				</p>
				<p>
					Pots esborrar aquestes dades des de la configuració del navegador.
					Això pot tancar la sessió i eliminar partides que només estiguin
					desades al dispositiu.
				</p>
			</section>

			<section className="space-y-3" aria-labelledby="reddit">
				<h2 id="reddit" className="text-base font-semibold">
					La comunitat de Reddit
				</h2>
				<p>
					Cada dia, l'aplicació garbuix-bot publica el Garbuix del dia a{" "}
					<a href="https://www.reddit.com/r/garbuix/" className="text-link">
						r/garbuix
					</a>
					. Funciona a la plataforma Devvit de Reddit i només desa els
					identificadors de les seves pròpies publicacions, per saber què ha
					publicat i quina publicació ha de deixar de fixar.
				</p>
				<p>
					L'aplicació no llegeix ni desa dades dels usuaris de Reddit, i no
					relaciona els comptes de Reddit amb les partides de Garbuix. El que
					publiques a Reddit es regeix per la{" "}
					<a
						href="https://www.reddit.com/policies/privacy-policy"
						className="text-link"
					>
						política de privacitat de Reddit
					</a>
					.
				</p>
			</section>

			<section className="space-y-3" aria-labelledby="proveidors">
				<h2 id="proveidors" className="text-base font-semibold">
					Proveïdors i transferències
				</h2>
				<p>
					OVHcloud allotja el servidor del joc a la Unió Europea. Google intervé
					quan tries iniciar-hi sessió. Resend envia els correus amb el codi per
					entrar. Fem servir Anthropic per generar pistes a partir de paraules
					del diccionari; no hi enviem el perfil del jugador per generar-les.
					PostHog desa les estadístiques d'ús, que rep sense dades que
					t'identifiquin. Reddit allotja la comunitat r/garbuix i executa
					l'aplicació que hi publica el joc de cada dia.
				</p>
				<p>
					Els informes d'errors s'envien a la nostra instància de GlitchTip, i
					les estadístiques d'ús, al servei de PostHog a la Unió Europea. Pots
					demanar-nos informació sobre l'allotjament i el tractament d'aquestes
					dades per correu.
				</p>
			</section>

			<section className="space-y-3" aria-labelledby="conservacio">
				<h2 id="conservacio" className="text-base font-semibold">
					Quant de temps conservem les dades?
				</h2>
				<p>
					Les dades locals es conserven fins que les esborres. Les del compte i
					les partides es mantenen mentre conserves el compte o fins que
					n'obtinguis la supressió, llevat de les obligacions legals de
					conservació que siguin aplicables.
				</p>
				<p>
					Les dades de classificació en temps real caduquen 48 hores després de
					l'última actualització. Les pistes compartides i els registres de
					peticions tenen un termini de caducitat de 24 hores. Els informes
					d'errors tenen un termini de retenció de 90 dies, segons la
					configuració predeterminada de GlitchTip que utilitzem. Els comptadors
					contra abusos s'esborren al cap d'una hora com a màxim, i les
					estadístiques d'ús es conserven un màxim de 25 mesos.
				</p>
			</section>

			<section
				className="space-y-3 border-t border-border/40 pt-6"
				aria-labelledby="drets"
			>
				<h2 id="drets" className="text-base font-semibold">
					Els teus drets
				</h2>
				<p>
					Pots sol·licitar l'accés, la rectificació, la supressió, la limitació
					i, quan correspongui, la portabilitat de les teves dades. També pots
					oposar-te al tractament basat en l'interès legítim. Escriu a{" "}
					<a href="mailto:roger@clotet.dev" className="text-link">
						roger@clotet.dev
					</a>
					. Si consideres que no hem atès els teus drets, pots presentar una
					reclamació davant l'{" "}
					<a href="https://www.aepd.es/" className="text-link">
						Agència Espanyola de Protecció de Dades
					</a>
					.
				</p>
			</section>
		</article>
	);
}
