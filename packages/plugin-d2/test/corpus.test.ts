import { join } from "node:path";
import { corpusSuite } from "../../core/test/corpus-suite.js";
import { d2Plugin } from "../src/index.js";

corpusSuite(d2Plugin(), join(import.meta.dirname, "fixtures"));
