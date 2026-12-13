import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const apiRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

interface OpenApiOperation {
  tags?: string[];
  "x-required-permissions"?: string[];
  "x-integration-scopes"?: string[];
  "x-required-module"?: string;
  [key: string]: unknown;
}

async function specification(fileName: string) {
  return JSON.parse(await readFile(path.join(apiRoot, fileName), "utf8")) as {
    paths: Record<string, Record<string, OpenApiOperation>>;
  };
}

test("OpenAPI publica contratos filtrados para cada frente vendável", async () => {
  const [campo, laboratorio, estoque, gestao] = await Promise.all([
    specification("openapi-campo-v1.json"),
    specification("openapi-laboratorio-v1.json"),
    specification("openapi-estoque-v1.json"),
    specification("openapi-gestao-v1.json"),
  ]);
  const paths = (document: Awaited<ReturnType<typeof specification>>) =>
    Object.keys(document.paths);

  assert.ok(paths(campo).some((path) => path.endsWith("/visitas")));
  assert.ok(paths(campo).some((path) => path.endsWith("/imoveis")));
  assert.ok(!paths(campo).some((path) => path.includes("/estoque")));
  assert.ok(!paths(campo).some((path) => path.includes("/amostras")));

  assert.ok(paths(laboratorio).some((path) => path.endsWith("/amostras")));
  assert.ok(!paths(laboratorio).some((path) => path.endsWith("/visitas")));
  assert.ok(!paths(laboratorio).some((path) => path.includes("/estoque")));

  assert.ok(paths(estoque).some((path) => path.includes("/estoque")));
  assert.ok(!paths(estoque).some((path) => path.endsWith("/visitas")));
  assert.ok(!paths(estoque).some((path) => path.includes("/amostras")));

  assert.ok(paths(gestao).some((path) => path.includes("/relatorios")));
  assert.ok(paths(gestao).some((path) => path.includes("/planejamento")));
});

test("contratos OpenAPI documentam autorização, licença e scopes de parceiros", async () => {
  const full = await specification("openapi-v1.json");
  const operations = Object.values(full.paths).flatMap((path) =>
    Object.values(path),
  );
  const visitWrite = operations.find((operation) =>
    operation["x-required-permissions"]?.includes("visits:write"),
  );
  const labWrite = operations.find((operation) =>
    operation["x-required-permissions"]?.includes("laboratory:write"),
  );

  assert.ok(visitWrite);
  assert.ok(visitWrite["x-required-module"] === "CAMPO");
  assert.ok(visitWrite["x-integration-scopes"]?.includes("campo:write"));
  assert.ok(labWrite);
  assert.ok(labWrite["x-required-module"] === "LABORATORIO");
  assert.ok(
    labWrite["x-integration-scopes"]?.includes("laboratorio:results:write"),
  );
});
