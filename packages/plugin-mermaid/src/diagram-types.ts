// Mermaid diagram types the plugin draws (spec 004 FR-011, research R5). Each one is on the list
// because the browser suite proved its labels come out as SVG text with `htmlLabels: false`; a
// type whose labels stay in `foreignObject` would lose them all to the sealer, so it is refused
// (fail closed) until the corpus proves it.
export const drawnTypes: ReadonlySet<string> = new Set([
	"flowchart",
	"graph",
	"sequenceDiagram",
	"classDiagram",
	"stateDiagram-v2",
]);

/**
 * Edges a diagram may have (SC-008; docs/reference/render-cost.md). Mermaid lays out on the
 * page's thread, about 8 to 15 ms an edge in the browser suite, so the host's timer cannot
 * stop it. Flowcharts get this as Mermaid's `maxEdges`, which only its flowchart parser reads;
 * class and state diagrams are counted here, one relation or transition per line.
 */
export const maxEdges = 100;

const countedTypes: ReadonlySet<string> = new Set(["classDiagram", "stateDiagram-v2"]);

/** A line that relates two shapes: every relation and transition is drawn with -- or ... */
const edgeLine = /--|\.\./;

/** What a body may not hold, before Mermaid reads it, or `undefined`. */
export function refuseBody(source: string): string | undefined {
	// Directives and front matter can change Mermaid's config, its security level included.
	if (source.includes("%%{")) {
		return "%%{init}%% directives are refused: the consumer's theme and settings apply";
	}
	const lines = source.split("\n").map((line) => line.trim());
	const first = lines.find((line) => line !== "" && !line.startsWith("%%"));
	if (first === undefined) return "the diagram is empty";
	if (first === "---") {
		return "front matter is refused: the consumer's theme and settings apply";
	}
	const type = first.split(/\s/)[0] ?? "";
	if (!drawnTypes.has(type)) {
		return `"${type}" diagrams are not drawn; use one of ${[...drawnTypes].join(", ")}`;
	}
	if (countedTypes.has(type)) {
		const edges = lines.filter((line) => !line.startsWith("%%") && edgeLine.test(line)).length;
		if (edges > maxEdges) return `the diagram has ${edges} relations; the cap is ${maxEdges}`;
	}
	return undefined;
}
