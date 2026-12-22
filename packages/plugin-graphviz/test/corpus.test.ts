import { join } from "node:path";
import { corpusSuite } from "../../core/test/corpus-suite.js";
import { graphvizPlugin } from "../src/index.js";

corpusSuite(graphvizPlugin(), join(import.meta.dirname, "fixtures"));
