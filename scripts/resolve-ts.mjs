/**
 * Lets plain Node load the app's source as the worker needs it: some files (the generated program client) import without a file extension ("../types"), and some
 * use the app's "@/" alias for src/. Next resolves both when it builds; this does the same at run time, so the worker needs no build step.
 */
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");

function asFile(p) {
  for (const candidate of [p, `${p}.ts`, `${p}.tsx`, path.join(p, "index.ts")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

export async function resolve(specifier, context, next) {
  let base = null;
  if (specifier.startsWith("@/")) base = path.join(SRC, specifier.slice(2));
  else if ((specifier === "." || specifier === ".." || specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
  if (base && !path.extname(base).match(/^\.(ts|tsx|js|mjs|json)$/)) {
    const file = asFile(base);
    if (file) return next(pathToFileURL(file).href, context);
  }
  if (base && specifier.startsWith("@/")) {
    const file = asFile(base);
    if (file) return next(pathToFileURL(file).href, context);
  }
  try {
    return await next(specifier, context);
  } catch (e) {
    // A package path written without its extension ("next/server"), which bundlers accept and Node does not.
    if (e?.code === "ERR_MODULE_NOT_FOUND" && !specifier.startsWith(".") && !path.extname(specifier)) return next(`${specifier}.js`, context);
    throw e;
  }
}
