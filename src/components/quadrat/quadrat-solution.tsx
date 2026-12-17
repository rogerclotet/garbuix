import { getRemainingBoard } from "@/lib/quadrat-board";
import type { QuadratPuzzlePublic } from "@/lib/quadrat-types";
import { QuadratBoard } from "./quadrat-board";

export function QuadratSolution({
	letters,
	cellUses,
	connections,
	words,
}: Pick<QuadratPuzzlePublic, "letters" | "cellUses" | "connections"> & {
	words: string[];
}) {
	const board = getRemainingBoard({ cellUses, connections }, []);

	return (
		<div className="space-y-4">
			<div className="pointer-events-none mx-auto w-full max-w-72">
				<QuadratBoard
					ariaLabel="Tauler de lletres d'ahir"
					letters={letters}
					connections={connections}
					board={board}
					path={[]}
					readOnly
					interactive={false}
					complete={false}
					flashPath={null}
					onPathChange={() => {}}
					onRelease={() => {}}
				/>
			</div>
			<ul className="flex flex-wrap justify-center gap-x-2 text-[13px] font-extrabold leading-[18px] text-primary">
				{words.map((word) => (
					<li key={word}>{word.toUpperCase()}</li>
				))}
			</ul>
		</div>
	);
}
