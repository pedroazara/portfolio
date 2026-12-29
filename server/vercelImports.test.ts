import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * A Vercel roda as funções como ESM no Node, que não resolve import relativo
 * sem extensão: a função cairia ao carregar, e só em produção. Percorre a
 * cadeia de imports a partir de cada arquivo de api/.
 */
function missingExtensions(entry: string, seen = new Set<string>()): string[] {
  if (seen.has(entry)) return [];
  seen.add(entry);
  const js = ts.transpileModule(fs.readFileSync(entry, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  return ts.preProcessFile(js).importedFiles.map((f) => f.fileName).filter((f) => f.startsWith(".")).flatMap((spec) => {
    if (!spec.endsWith(".js")) return [`${path.relative(process.cwd(), entry)}: ${spec}`];
    return missingExtensions(path.resolve(path.dirname(entry), spec.replace(/\.js$/, ".ts")), seen);
  });
}

describe("imports das funções da Vercel", () => {
  it.each(fs.readdirSync("api").filter((f) => f.endsWith(".ts")))("api/%s usa extensão .js em toda a cadeia", (file) => {
    expect(missingExtensions(path.resolve("api", file))).toEqual([]);
  });
});
