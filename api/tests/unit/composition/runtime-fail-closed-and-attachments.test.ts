import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../../../", import.meta.url);

test("composição declara portas e falha fechada para os cinco drivers reais", async () => {
  const source = await readFile(
    new URL("hosts/hybrid-composition.ts", root),
    "utf8",
  );
  for (const moduleName of [
    "TERRITORIOS",
    "CAMPO",
    "ESTOQUE",
    "LABORATORIO",
    "GESTAO",
  ])
    assert.match(source, new RegExp(`${moduleName}: \\[`));
  assert.match(source, /if \(!driver\)/);
  assert.match(source, /if \(missingPorts\.length > 0\)/);
  assert.match(source, /throw new ModuleDriverConfigurationError/);
  assert.match(source, /createRuntimeModuleDrivers/);
});

test("contrato de anexos permite apenas referência externa e metadados tenant-scoped", async () => {
  const [port, repository, routes] = await Promise.all([
    readFile(
      new URL("modules/campo/application/attachment-storage-port.ts", root),
      "utf8",
    ),
    readFile(
      new URL(
        "database/prisma-adapters/prisma-attachment-reference-repository.ts",
        root,
      ),
      "utf8",
    ),
    readFile(new URL("modules/campo/adapters/http/routes.ts", root), "utf8"),
  ]);
  for (const method of [
    "registerExternalReference",
    "getReference",
    "revokeReference",
  ])
    assert.match(port, new RegExp(method));
  assert.doesNotMatch(port, /resolveUrl|store\s*\(|download\s*\(/i);
  assert.match(repository, /withPrismaTenant/);
  assert.match(repository, /prefeitura_id/);
  assert.match(routes, /ATTACHMENT_UPLOAD_UNSUPPORTED/);
  assert.match(routes, /status\(501\)/);
});
