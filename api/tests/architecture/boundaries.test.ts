import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const prohibited = /(?:database\/mock|adapters\/outbound\/mock)/;

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) return sourceFiles(target);
      return /\.tsx?$/.test(entry.name) ? [target] : [];
    }),
  );
  return nested.flat();
}

test("domain, application e server não importam adapters concretos mockados", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const roots = ["backend/domain", "backend/application", "server"].map(
    (item) => path.join(root, item),
  );
  const files = (await Promise.all(roots.map(sourceFiles))).flat();
  const violations: string[] = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(
      /(?:from\s*["']([^"']+)["']|import\s*["']([^"']+)["'])/g,
    )) {
      const dependency = match[1] ?? match[2] ?? "";
      if (prohibited.test(dependency))
        violations.push(`${file}: ${dependency}`);
    }
  }
  assert.deepEqual(violations, []);
});
