// Generates the paper trading program's TypeScript client from its Anchor IDL (anchor/target/idl, copied to src/lib/paper/idl by `anchor build` + this script).
// Run it after the program's interface changes: `pnpm paper:client`. The output in src/lib/paper/generated is committed, so nobody needs the Rust toolchain to use it.
import { createFromRoot } from "codama";
import { rootNodeFromAnchor } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";
import { copyFileSync, existsSync, readFileSync } from "node:fs";

const built = "anchor/target/idl/paper_trading.json";
const kept = "src/lib/paper/idl/paper_trading.json";
if (existsSync(built)) copyFileSync(built, kept);
const idl = JSON.parse(readFileSync(kept, "utf8"));
const codama = createFromRoot(rootNodeFromAnchor(idl));
await codama.accept(renderVisitor("src/lib/paper/generated", { formatCode: false, deleteFolderBeforeRendering: true }));
console.log("Generated src/lib/paper/generated");
