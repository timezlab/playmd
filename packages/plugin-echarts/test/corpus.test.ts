import { join } from "node:path";
import { corpusSuite } from "../../core/test/corpus-suite.js";
import { echartsPlugin } from "../src/index.js";

corpusSuite(echartsPlugin(), join(import.meta.dirname, "fixtures"));
