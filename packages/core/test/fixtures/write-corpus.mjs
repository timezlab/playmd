// Node only: rewrites a diagram plugin's corpus/*.svg and dropped.json (spec 004 T037 to T039,
// and T043 for Mermaid's corpus, which the browser suite draws).
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Writes `files` and their drop lists under `fixturesDir`, and prints each list for review. */
export function writeCorpusFiles(files, dropped, fixturesDir) {
	const refused = Object.entries(dropped).filter(([, list]) => list.some((item) => item.startsWith("REFUSED")));
	if (refused.length > 0) throw new Error(`the sealer refused ${refused.map(([name]) => name).join(", ")}`);
	const corpus = join(fixturesDir, "corpus");
	mkdirSync(corpus, { recursive: true });
	for (const old of readdirSync(corpus)) if (old.endsWith(".svg")) rmSync(join(corpus, old));
	for (const [name, svg] of Object.entries(files)) writeFileSync(join(corpus, name), svg);
	writeFileSync(join(fixturesDir, "dropped.json"), `${JSON.stringify(dropped, null, "\t")}\n`);
	for (const [name, list] of Object.entries(dropped)) {
		console.log(`${name} (${files[name].length} B): ${list.join("; ") || "nothing dropped"}`);
	}
}
