import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { createInMemoryDependencies } from "../../../hosts/hybrid-composition";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let app: FastifyInstance;
let aceToken = "";
let laboratoryToken = "";
let recifeLaboratoryToken = "";

async function login(email: string, role: string) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers: { "content-type": "application/json" },
    payload: JSON.stringify({ email, password: "vigia123", role }),
  });
  assert.equal(response.statusCode, 200);
  return (
    response.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? ""
  );
}

before(async () => {
  const { buildApp } = await import("../../../server/fastify-app");
  app = await buildApp(createInMemoryDependencies());
  aceToken = await login("ace@vigia.local", "AGENTE_CAMPO");
  laboratoryToken = await login("laboratorista@vigia.local", "LABORATORISTA");
  recifeLaboratoryToken = await login(
    "laboratorista@recife.vigia.local",
    "LABORATORISTA",
  );
});

after(async () => app.close());

test("perfis de campo e laboratório têm limites de escrita e escopo municipal", async () => {
  const forbiddenStockWrite = await app.inject({
    method: "POST",
    url: "/v1/lagoa-de-itaenga/estoque/movimentacoes",
    headers: {
      authorization: `Bearer ${aceToken}`,
      "content-type": "application/json",
    },
    payload: JSON.stringify({
      produtoId: "bti-granulado",
      tipo: "AJUSTE",
      quantidade: 1,
    }),
  });
  assert.equal(forbiddenStockWrite.statusCode, 403);
  const fieldVisitWrite = await app.inject({
    method: "POST",
    url: "/v1/lagoa-de-itaenga/visitas",
    headers: {
      authorization: `Bearer ${laboratoryToken}`,
      "content-type": "application/json",
    },
    payload: JSON.stringify({
      imovelId: "property-1",
      cicloId: "ciclo-2026-6",
      acesso: "REALIZADO",
    }),
  });
  assert.equal(fieldVisitWrite.statusCode, 403);
  const crossTenant = await app.inject({
    method: "GET",
    url: "/v1/recife/amostras/amostra-001",
    headers: { authorization: `Bearer ${recifeLaboratoryToken}` },
  });
  assert.equal(crossTenant.statusCode, 404);
});

test("troca de papel recalcula permissões no token seguinte", async () => {
  const switched = await app.inject({
    method: "POST",
    url: "/v1/auth/switch-role",
    headers: {
      authorization: `Bearer ${aceToken}`,
      "content-type": "application/json",
    },
    payload: JSON.stringify({ role: "GESTOR" }),
  });
  assert.ok([200, 201].includes(switched.statusCode));
  const token =
    switched.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? "";
  assert.ok(token);
  const response = await app.inject({
    method: "POST",
    url: "/v1/lagoa-de-itaenga/atribuicoes",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    payload: JSON.stringify({
      quarteiraoId: "quarteirao-30",
      aceId: "u-4",
      cicloId: "ciclo-2026-6",
    }),
  });
  assert.equal(response.statusCode, 201);
});
