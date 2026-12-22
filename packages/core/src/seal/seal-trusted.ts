// The trusted-engine sealer: its guard and its HTML parser, kept together for the synchronous
// `seal` and the tests (spec 004 research R1 split them so each loads on its own).
export { guardTrusted } from "./guard-trusted.js";
export { parseTrustedHtml } from "./parse-trusted-html.js";
