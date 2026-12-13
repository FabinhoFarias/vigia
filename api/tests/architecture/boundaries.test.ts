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
      /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)["']/g,
    )) {
      const dependency = match[1] ?? "";
      if (prohibited.test(dependency))
        violations.push(`${file}: ${dependency}`);
    }
  }
  assert.deepEqual(violations, []);
});

test("domain, application e server não dependem do Prisma ou dos adapters", async () => {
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
    if (
      source.includes("@prisma/client") ||
      source.includes("adapters/outbound/prisma")
    )
      violations.push(file);
  }
  assert.deepEqual(violations, []);
});

test("ports têm um único local canônico, separados em entrada e saída", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const portsRoot = path.join(root, "backend/application/ports");
  const entries = await readdir(portsRoot, { withFileTypes: true });
  assert.deepEqual(
    entries.filter((entry) => entry.isFile()).map((entry) => entry.name),
    [],
    "mantenha os contratos apenas em inbound/ ou outbound/",
  );
});

test("somente composition instancia os adapters mockados concretos", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const backendFiles = await sourceFiles(path.join(root, "backend"));
  const candidateFiles = backendFiles.filter(
    (file) =>
      !file.includes(`${path.sep}adapters${path.sep}`) &&
      !file.includes(`${path.sep}composition${path.sep}`),
  );
  const violations: string[] = [];
  for (const file of candidateFiles) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(
      /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)["']/g,
    )) {
      const dependency = match[1] ?? "";
      if (dependency.includes("adapters/outbound/mock"))
        violations.push(`${file}: ${dependency}`);
    }
  }
  assert.deepEqual(violations, []);
});

test("stores operacionais legados não existem nem são importados", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  for (const legacyFile of [
    "database/mock/stores/ace-memory-store.ts",
    "database/mock/stores/workflow-memory-store.ts",
  ]) {
    await assert.rejects(readFile(path.join(root, legacyFile), "utf8"), {
      code: "ENOENT",
    });
  }
  const files = await sourceFiles(root);
  const imports: string[] = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    if (
      /from\s*["'][^"']*(?:ace-memory-store|workflow-memory-store)/.test(source)
    )
      imports.push(file);
  }
  assert.deepEqual(imports, []);
});

test("app.ts é composition root e os endpoints ficam em módulos por domínio", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const appSource = await readFile(path.join(root, "server/app.ts"), "utf8");
  assert.ok(appSource.split("\n").length < 250);
  assert.doesNotMatch(appSource, /app\.(?:get|post|patch|put|delete)\(/);

  const routesDirectory = path.join(root, "server/routes");
  const expected = [
    "health.routes.ts",
    "auth.routes.ts",
    "territories.routes.ts",
    "visits.routes.ts",
    "laboratory.routes.ts",
    "inventory.routes.ts",
    "planning.routes.ts",
    "occurrences.routes.ts",
    "reports.routes.ts",
    "admin.routes.ts",
  ];
  const available = new Set(await readdir(routesDirectory));
  for (const file of expected) assert.ok(available.has(file), file);

  const routeSources = await Promise.all(
    expected.map((file) => readFile(path.join(routesDirectory, file), "utf8")),
  );
  const mountedEndpoints = routeSources.reduce(
    (total, source) =>
      total +
      [...source.matchAll(/app\.(?:get|post|patch|put|delete)\(/g)].length,
    0,
  );
  assert.ok(mountedEndpoints >= 60);
});
