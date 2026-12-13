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
  const roots = ["core/domain", "core/application", "server"].map((item) =>
    path.join(root, item),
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
  const roots = ["core/domain", "core/application", "server"].map((item) =>
    path.join(root, item),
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

test("os caminhos legados foram removidos", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  for (const parts of [
    ["backend"],
    ["database", "mock", "repositories"],
    ["modules", "gestao", "route-context.ts"],
    ["modules", "gestao", "application", "transaction-port.ts"],
  ]) {
    await assert.rejects(readdir(path.join(root, ...parts)), {
      code: "ENOENT",
    });
  }
});

test("adapters HTTP não contêm acesso a repositórios ou banco", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const moduleRoots = [
    "territorios",
    "campo",
    "laboratorio",
    "estoque",
    "gestao",
  ].map((name) => path.join(root, "modules", name, "adapters/http"));
  const files = (await Promise.all(moduleRoots.map(sourceFiles))).flat();
  const violations: string[] = [];
  const importPattern =
    /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)["']/g;
  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(importPattern)) {
      const dependency = match[1] ?? "";
      if (/(?:database\/mock|adapters\/mock|Repository)/.test(dependency))
        violations.push(`${path.relative(root, file)}: ${dependency}`);
    }
    if (/new\s+\w*Repository\s*\(/.test(source))
      violations.push(`${path.relative(root, file)}: instancia repositório`);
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

test("app.ts é composition root e handlers HTTP vivem nas fatias verticais", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const appSource = await readFile(path.join(root, "server/app.ts"), "utf8");
  assert.ok(appSource.split("\n").length < 250);
  assert.doesNotMatch(appSource, /app\.(?:get|post|patch|put|delete)\(/);

  const routeFiles = [
    "modules/territorios/adapters/http/territories.routes.ts",
    "modules/territorios/adapters/http/properties.routes.ts",
    "modules/territorios/adapters/http/location-events.routes.ts",
    "modules/campo/adapters/http/routes.ts",
    "modules/laboratorio/adapters/http/routes.ts",
    "modules/estoque/adapters/http/routes.ts",
    "modules/gestao/adapters/http/planning.routes.ts",
    "modules/gestao/adapters/http/occurrences.routes.ts",
    "modules/gestao/adapters/http/reports.routes.ts",
  ];
  const routeSources = await Promise.all(
    routeFiles.map((file) => readFile(path.join(root, file), "utf8")),
  );
  const mountedEndpoints = routeSources.reduce(
    (total, source) =>
      total +
      [...source.matchAll(/app\.(?:get|post|patch|put|delete)\(/g)].length,
    0,
  );
  assert.ok(mountedEndpoints >= 60);
});

test("o contexto HTTP legado foi removido e módulos exportam rotas pela fachada", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  await assert.rejects(
    readFile(path.join(root, "server/routes/route-context.ts"), "utf8"),
    { code: "ENOENT" },
  );
  await assert.rejects(
    readFile(
      path.join(root, "server/composition/http-route-composition.ts"),
      "utf8",
    ),
    { code: "ENOENT" },
  );
  for (const [moduleName, exportName] of [
    ["territorios", "registerTerritoriosModule"],
    ["campo", "registerCampoModule"],
    ["laboratorio", "registerLaboratorioModule"],
    ["estoque", "registerEstoqueModule"],
    ["gestao", "registerGestaoModule"],
  ]) {
    const source = await readFile(
      path.join(root, "modules", moduleName, "index.ts"),
      "utf8",
    );
    assert.match(source, new RegExp(exportName));
  }
});

test("server usa somente fachadas públicas dos módulos", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const files = await sourceFiles(path.join(root, "server"));
  const violations: string[] = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(
      /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)['"]/g,
    )) {
      const dependency = match[1] ?? "";
      if (/modules\/[^/]+\/(?:adapters|application)\//.test(dependency)) {
        violations.push(`${file}: ${dependency}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test("adapters HTTP não importam diretamente mocks nem infraestrutura mockada", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const moduleRoots = [
    "territorios",
    "campo",
    "laboratorio",
    "estoque",
    "gestao",
  ].map((name) => path.join(root, "modules", name, "adapters/http"));
  const files = (await Promise.all(moduleRoots.map(sourceFiles))).flat();
  const violations: string[] = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(
      /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)["']/g,
    )) {
      const dependency = match[1] ?? "";
      if (/(?:adapters\/mock|database\/mock)/.test(dependency)) {
        violations.push(`${file}: ${dependency}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test("módulos não importam arquivos de outras fatias verticais", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const modulesRoot = path.join(root, "modules");
  const moduleNames = [
    "territorios",
    "campo",
    "estoque",
    "laboratorio",
    "gestao",
  ];
  const files = await sourceFiles(modulesRoot);
  const violations: string[] = [];
  const importPattern =
    /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)["']/g;

  for (const file of files) {
    const source = await readFile(file, "utf8");
    const owner = path.relative(modulesRoot, file).split(path.sep)[0];
    for (const match of source.matchAll(importPattern)) {
      const specifier = match[1] ?? "";
      if (!specifier.startsWith(".")) continue;
      const resolved = path.resolve(path.dirname(file), specifier);
      const relative = path.relative(modulesRoot, resolved);
      const target = relative.split(path.sep)[0];
      if (moduleNames.includes(target) && target !== owner)
        violations.push(
          `${path.relative(root, file)} -> ${specifier} (${target})`,
        );
    }
  }
  assert.deepEqual(violations, []);
});

test("cada módulo contém as quatro camadas verticais", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  for (const moduleName of [
    "territorios",
    "campo",
    "laboratorio",
    "estoque",
    "gestao",
  ]) {
    const moduleRoot = path.join(root, "modules", moduleName);
    for (const layer of [
      "domain",
      "application",
      "adapters/http",
      "adapters/mock",
    ]) {
      const layerPath = path.join(moduleRoot, layer);
      const entries = await readdir(layerPath);
      assert.ok(
        entries.length > 0,
        `${moduleName}/${layer} não pode estar vazio`,
      );
    }
    await readFile(path.join(moduleRoot, "index.ts"), "utf8");
  }
});

test("módulos não importam internos de outros módulos e preservam a direção das camadas", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const moduleNames = [
    "territorios",
    "campo",
    "laboratorio",
    "estoque",
    "gestao",
  ];
  const violations: string[] = [];
  const coreFiles = await sourceFiles(path.join(root, "core"));
  for (const file of coreFiles) {
    const source = await readFile(file, "utf8");
    if (/from\s*["'][^"']*modules\//.test(source)) violations.push(file);
  }

  for (const moduleName of moduleNames) {
    const moduleRoot = path.join(root, "modules", moduleName);
    const files = await sourceFiles(moduleRoot);
    for (const file of files) {
      const source = await readFile(file, "utf8");
      const relative = path.relative(moduleRoot, file);
      const layer = relative.split(path.sep)[0];
      for (const match of source.matchAll(
        /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)["']/g,
      )) {
        const dependency = match[1] ?? "";
        if (/(?:^|\/)server\//.test(dependency)) {
          violations.push(
            `${file}: módulo depende da camada server: ${dependency}`,
          );
        }
        if (dependency.startsWith(".")) {
          const resolved = path.resolve(path.dirname(file), dependency);
          for (const other of moduleNames) {
            if (other === moduleName) continue;
            const otherRoot = path.join(root, "modules", other);
            const relativeTarget = path.relative(otherRoot, resolved);
            const targetsOtherModule =
              relativeTarget === "" ||
              (!relativeTarget.startsWith("..") &&
                !path.isAbsolute(relativeTarget));
            const targetsPublicFacade =
              relativeTarget === "" ||
              /^index(?:\.(?:ts|tsx|js))?$/.test(relativeTarget);
            if (targetsOtherModule && !targetsPublicFacade) {
              violations.push(`${file}: ${dependency}`);
            }
          }
        }
        if (
          layer === "domain" &&
          /(?:application|adapters)\//.test(dependency)
        ) {
          violations.push(
            `${file}: camada de domínio depende de ${dependency}`,
          );
        }
        if (layer === "application" && /adapters\//.test(dependency)) {
          violations.push(
            `${file}: camada de aplicação depende de ${dependency}`,
          );
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});

test("core não possui fábrica de serviços de módulos nem importa módulos", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  await assert.rejects(
    readFile(
      path.join(root, "core/adapters/http/module-route-services.ts"),
      "utf8",
    ),
    { code: "ENOENT" },
  );
  const files = await sourceFiles(path.join(root, "core"));
  const violations: string[] = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    if (/(?:from\s*|import\s*\(?\s*)["'][^"']*(?:^|\/)modules\//.test(source)) {
      violations.push(file);
    }
  }
  assert.deepEqual(violations, []);
});

test("adapters HTTP não importam mock ou banco diretamente", async () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const moduleFiles = await sourceFiles(path.join(root, "modules"));
  const routeFiles = moduleFiles.filter(
    (file) =>
      (file.includes(`${path.sep}adapters${path.sep}http${path.sep}`) &&
        file.endsWith(".routes.ts")) ||
      file.endsWith(`${path.sep}routes.ts`),
  );
  const violations: string[] = [];
  for (const file of routeFiles) {
    const source = await readFile(file, "utf8");
    if (
      /(?:from\s*|import\s*\(?\s*)["'][^"']*(?:database\/mock|adapters\/(?:mock|outbound\/mock))/.test(
        source,
      )
    ) {
      violations.push(file);
    }
  }
  assert.deepEqual(violations, []);
});
