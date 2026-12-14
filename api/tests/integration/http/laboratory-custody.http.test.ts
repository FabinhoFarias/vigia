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
let laboratorioToken = "";
let otherCityToken = "";

async function inject(
  url: string,
  method = "GET",
  token?: string,
  body?: unknown,
) {
  return app.inject({
    method,
    url,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { payload: JSON.stringify(body) } : {}),
  });
}

async function login(email: string, role: string) {
  const response = await inject("/v1/auth/login", "POST", undefined, {
    email,
    password: "vigia123",
    role,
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
  db = createMockDatabase();
  const dependencies = createInMemoryDependencies({}, { database: db });
  app = await buildApp(dependencies);
  db.relational.update("amostra", "amostra-001", "lagoa-de-itaenga", {
    status: "COLETADA",
    estado: "COLETADA",
  });
  laboratorioToken = await login("laboratorista@vigia.local", "LABORATORISTA");
  otherCityToken = await login(
    "laboratorista@recife.vigia.local",
    "LABORATORISTA",
  );
  assert.ok(laboratorioToken && otherCityToken);
});

after(async () => app.close());

test("laboratório impede pular recebimento e mantém a cadeia de custódia por prefeitura", async () => {
  const skip = await inject(
    "/v1/lagoa-de-itaenga/amostras/amostra-001/analise",
    "POST",
    laboratorioToken,
    {},
  );
  assert.equal(skip.statusCode, 409);
  const receive = await inject(
    "/v1/lagoa-de-itaenga/amostras/amostra-001/recebimento",
    "POST",
    laboratorioToken,
    { observacao: "Lacre íntegro" },
  );
  assert.equal(receive.statusCode, 200);
  const start = await inject(
    "/v1/lagoa-de-itaenga/amostras/amostra-001/analise",
    "POST",
    laboratorioToken,
    {},
  );
  assert.equal(start.statusCode, 200);
  const result = await inject(
    "/v1/lagoa-de-itaenga/amostras/amostra-001/resultado",
    "POST",
    laboratorioToken,
    { resultado: "POSITIVO" },
  );
  assert.equal(result.statusCode, 201);
  const crossTenant = await inject(
    "/v1/recife/amostras/amostra-001",
    "GET",
    otherCityToken,
  );
  assert.equal(crossTenant.statusCode, 404);
  assert.equal(
    db.relational.findMany("movimento_amostra", "lagoa-de-itaenga", {
      amostra_id: "amostra-001",
    }).length >= 3,
    true,
  );
});
