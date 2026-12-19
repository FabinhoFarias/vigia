import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import type { ApiUseCases } from "../../../modules/gestao/application/api-use-cases";

type ApiApp = Awaited<
  ReturnType<typeof import("../../../server/fastify-app").buildApp>
>;

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

describe("borda HTTP com dependências mockadas isoladas", () => {
  let app: ApiApp;
  let dependencies: ApiUseCases;

  beforeEach(async () => {
    const [{ buildApp }, { createInMemoryDependencies }] = await Promise.all([
      import("../../../server/fastify-app"),
      import("../../../hosts/api-dependencies"),
    ]);
    dependencies = createInMemoryDependencies();
    app = await buildApp(dependencies);
  });

  afterEach(async () => {
    await app.close();
  });

  async function login(role: string, email = "teste@vigia.local") {
    const response = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email, password: "vigia123", role },
    });
    assert.equal(response.statusCode, 200, response.body);
    const cookie = response.headers["set-cookie"];
    const serialized = Array.isArray(cookie) ? cookie[0] : cookie;
    const token = serialized?.match(/vigia_access_token=([^;]+)/)?.[1];
    assert.ok(token, "o login deve emitir cookie de sessão HttpOnly");
    return token;
  }

  test("`inject` alcança rotas protegidas sem abrir uma porta", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/lagoa-de-itaenga/imoveis",
    });
    assert.equal(response.statusCode, 401);
    assert.match(response.headers["cache-control"] ?? "", /no-store/i);
  });

  test("RBAC bloqueia um agente na leitura de usuários", async () => {
    const token = await login("AGENTE_CAMPO");
    const response = await app.inject({
      method: "GET",
      url: "/v1/lagoa-de-itaenga/usuarios",
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(response.statusCode, 403);
  });

  test("schema de visita inválido retorna 400 antes de executar o caso de uso", async () => {
    const token = await login("AGENTE_CAMPO");
    const response = await app.inject({
      method: "POST",
      url: "/v1/lagoa-de-itaenga/visitas",
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    assert.equal(response.statusCode, 400);
    assert.equal(response.json().error.code, "VALIDATION_ERROR");
  });

  test("identidade de Recife não acessa o escopo de Lagoa de Itaenga", async () => {
    const token = await login("GESTOR", "gestor@recife.vigia.local");
    const response = await app.inject({
      method: "GET",
      url: "/v1/lagoa-de-itaenga/imoveis",
      headers: { authorization: `Bearer ${token}` },
    });
    // 404 é intencional: a API não revela se um recurso existe em outro tenant.
    assert.equal(response.statusCode, 404);
  });

  test("cada prefeitura permanece vinculada à sua plataforma", async () => {
    assert.equal(
      await dependencies.moduleEntitlementGuard?.platformMatches(
        "lagoa-de-itaenga",
        "plataforma-vigia",
      ),
      true,
    );
    assert.equal(
      await dependencies.moduleEntitlementGuard?.platformMatches(
        "recife",
        "plataforma-parceira-demo",
      ),
      true,
    );
    assert.equal(
      await dependencies.moduleEntitlementGuard?.platformMatches(
        "recife",
        "plataforma-vigia",
      ),
      false,
    );

    const token = await login("GESTOR", "gestor@recife.vigia.local");
    const response = await app.inject({
      method: "GET",
      url: "/v1/recife/imoveis",
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(response.statusCode, 200, response.body);
  });

  test("uma mutação em uma composição não aparece na composição seguinte", async () => {
    const { createInMemoryDependencies } = await import(
      "../../../hosts/api-dependencies"
    );
    const outraComposicao = createInMemoryDependencies();
    const operationUuid = "isolamento-visita-0001";
    const created = await dependencies.aceOperations.createVisit(
      {
        imovelId: "property-1",
        cicloId: "ciclo-2026-6",
        acesso: "REALIZADO",
        dataAtividade: "2026-11-18",
      },
      "u-4",
      "lagoa-de-itaenga",
      operationUuid,
    );
    assert.equal(created.outcome, "created");
    assert.equal(
      (
        await outraComposicao.aceOperations.visits({
          municipalityId: "lagoa-de-itaenga",
        })
      ).some((row) => row.operationUuid === operationUuid),
      false,
    );
  });
});
