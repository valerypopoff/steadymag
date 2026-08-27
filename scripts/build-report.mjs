import { statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const workspace = process.cwd();
const manifestPath = resolve(workspace, "apps/studio/dist/.vite/manifest.json");
const budgetPath = resolve(workspace, "performance/baselines/studio-entry-build.json");

const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const budget = JSON.parse(await readFile(budgetPath, "utf8"));
const report = initialEntryReport(manifest, resolve(workspace, "apps/studio/dist"), budget.entry);

if (report.javaScriptBytes > budget.maximumInitialJavaScriptBytes || report.cssBytes > budget.maximumInitialCssBytes) {
  throw new Error([
    `Studio initial-route budget exceeded for ${budget.entry}.`,
    `JavaScript ${report.javaScriptBytes} / ${budget.maximumInitialJavaScriptBytes} bytes; CSS ${report.cssBytes} / ${budget.maximumInitialCssBytes} bytes.`,
    "Split a demonstrated noninitial Studio route or panel; do not raise Vite's warning threshold."
  ].join(" "));
}
console.log(JSON.stringify({ schemaVersion: 1, budget, report }, null, 2));

export function initialEntryReport(manifest, distDirectory, entry) {
  const visited = new Set();
  const visit = (key) => {
    if (visited.has(key)) return;
    visited.add(key);
    const chunk = manifest[key];
    if (!chunk) throw new Error(`Studio build manifest has no ${key} chunk.`);
    for (const imported of chunk.imports ?? []) visit(imported);
  };
  visit(entry);

  const files = new Set();
  for (const key of visited) {
    const chunk = manifest[key];
    files.add(chunk.file);
    for (const css of chunk.css ?? []) files.add(css);
  }
  const byteLength = (file) => statSync(resolve(distDirectory, file)).size;
  const javaScriptFiles = [...files].filter((file) => file.endsWith(".js"));
  const cssFiles = [...files].filter((file) => file.endsWith(".css"));
  return {
    entry,
    javaScriptBytes: javaScriptFiles.reduce((total, file) => total + byteLength(file), 0),
    cssBytes: cssFiles.reduce((total, file) => total + byteLength(file), 0),
    files: [...files].sort()
  };
}
