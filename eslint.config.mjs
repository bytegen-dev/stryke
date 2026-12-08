import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Installed agent skills (third-party scripts), not app code.
    ".claude/**",
    ".agents/**",
    // Generated from the program's IDL by `pnpm paper:client`; regenerate it instead of editing.
    "src/lib/paper/generated/**",
    "src/lib/predict/generated/**",
    // The Anchor program's own workspace (Rust).
    "anchor/**",
  ]),
]);

export default eslintConfig;
