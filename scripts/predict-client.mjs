// Generates the pm-AMM program's TypeScript client from its Anchor IDL (src/lib/predict/idl, from github.com/Mattdgn/pm-amm, MIT). Run it if the program's interface changes:
// `pnpm predict:client`. The output in src/lib/predict/generated is committed.
import { createFromRoot } from "codama";
import { rootNodeFromAnchor } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";
import { readFileSync } from "node:fs";

const idl = JSON.parse(readFileSync("src/lib/predict/idl/pm_amm.json", "utf8"));
const codama = createFromRoot(rootNodeFromAnchor(idl));
await codama.accept(renderVisitor("src/lib/predict/generated", { formatCode: false, deleteFolderBeforeRendering: true }));
console.log("Generated src/lib/predict/generated");
