// SC-007: stage 7 accepts only sealed trees. Each line below must fail to type check; if one
// compiles, `@ts-expect-error` is unused and `pnpm typecheck` fails.
import type { Root } from "hast";
import { emitSealed } from "../src/index.js";

// @ts-expect-error A literal tree is not sealed.
emitSealed({ type: "root", children: [] });

declare const plain: Root;
// @ts-expect-error A hast Root is not sealed.
emitSealed(plain);
