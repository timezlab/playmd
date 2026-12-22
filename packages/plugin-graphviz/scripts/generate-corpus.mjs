// Redraws test/fixtures/corpus/*.svg and test/fixtures/dropped.json from test/fixtures/diagrams.md
// (spec 004 T037 to T039), from the built dist/ of core and this plugin. Run `pnpm build` first,
// then review every dropped item by hand before committing the new list.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as core from "../../core/dist/index.js";
import { drawCorpus, droppedBy } from "../../core/test/fixtures/diagram-corpus.mjs";
import { writeCorpusFiles } from "../../core/test/fixtures/write-corpus.mjs";
import { graphvizPlugin } from "../dist/index.js";

const fixtures = fileURLToPath(new URL("../test/fixtures/", import.meta.url));
const fixture = readFileSync(`${fixtures}diagrams.md`, "utf8");
const files = await drawCorpus(core, graphvizPlugin(), fixture);
writeCorpusFiles(files, droppedBy(core, files), fixtures);
