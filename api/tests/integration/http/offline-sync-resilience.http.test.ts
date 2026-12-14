import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { createMockDatabase } from "../../../database/mock/create-mock-database";
import { createInMemoryDependencies } from "../../../hosts/hybrid-composition";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let app: FastifyInstance;
let db: ReturnType<typeof createMockDatabase>;
let aceToken = "";

async function inject(url: string, method = "GET", body?: unknown) {
  return app.inject({
    method,
    url,
    headers: {
      authorization: `Bearer ${aceToken}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { payload: JSON.stringify(body) } : {}),
  });
}

before(async () => {
  const [{ buildApp }] = await Promise.all([
    import("../../../server/fastify-app"),
  ]);
  db = createMockDatabase();
  app = await buildApp(createInMemoryDependencies({}, { database: db }));
  const login = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers: { "content-type": "application/json" },
    payload: JSON.stringify({
      email: "ace@vigia.local",
      password: "vigia123",
      role: "AGENTE_CAMPO",
    }),
  });
  assert.equal(login.statusCode, 200);
  aceToken =
    login.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? "";
  assert.ok(aceToken);
});

after(async () => app.close());

test("replay HTTP offline mantém uma visita e uma baixa de estoque", async () => {
  const payload = {
    imovelId: "property-1",
    cicloId: "ciclo-2026-6",
    acesso: "REALIZADO",
    dataAtividade: "2026-12-12",
    operationUuid: "http-replay-001",
    larvicida1Tipo: "BTI",
    larvicida1Quantidade: 1,
  };
  const results = await Promise.all(
    Array.from({ length: 3 }, () =>
      inject("/v1/lagoa-de-itaenga/visitas", "POST", payload),
    ),
  );
  assert.deepEqual(
    results.map((result) => result.statusCode).sort(),
    [200, 200, 201],
  );
  assert.equal(
    db.relational.findMany("visita", "lagoa-de-itaenga", {
      operation_uuid: "http-replay-001",
    }).length,
    1,
  );
  assert.equal(
    db.relational
      .findMany("movimentacao_estoque", "lagoa-de-itaenga")
      .filter((row) => row.operation_uuid === "http-replay-001:dose:1").length,
    1,
  );
});

test("visita de campo aceita saldo insuficiente e registra pendência de conciliação", async () => {
  const product = db.relational.findById(
    "produto_insumo",
    "bti-granulado",
    "lagoa-de-itaenga",
  );
  assert.ok(product);
  db.relational.update("produto_insumo", product.id, "lagoa-de-itaenga", {
    saldo: 0,
  });
  const response = await inject("/v1/lagoa-de-itaenga/visitas", "POST", {
    imovelId: "property-1",
    cicloId: "ciclo-2026-6",
    acesso: "REALIZADO",
    dataAtividade: "2026-12-13",
    operationUuid: "saldo-divergente-1",
    larvicida1Tipo: "BTI",
    larvicida1Quantidade: 1,
  });
  assert.equal(response.statusCode, 201);
  assert.equal(
    db.relational
      .findMany("pendencia_campo", "lagoa-de-itaenga", {
        tipo: "SALDO_DIVERGENTE",
      })
      .some((row) => row.id.includes("saldo-divergente-1")),
    true,
  );
});
