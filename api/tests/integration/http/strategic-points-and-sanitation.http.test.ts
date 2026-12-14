import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { createMockDatabase } from "../../../database/mock/create-mock-database";
import { createInMemoryDependencies } from "../../../hosts/hybrid-composition";
import { strategicInspectionStatus } from "../../../modules/territorios/domain/strategic-inspection";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let app: FastifyInstance;
let token = "";
let database: ReturnType<typeof createMockDatabase>;

before(async () => {
  const { buildApp } = await import("../../../server/fastify-app");
  database = createMockDatabase();
  app = await buildApp(createInMemoryDependencies({}, { database }));
  const login = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers: { "content-type": "application/json" },
    payload: JSON.stringify({
      email: "gestor@vigia.local",
      password: "vigia123",
      role: "GESTOR",
    }),
  });
  token =
    login.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? "";
  assert.equal(login.statusCode, 200);
  assert.ok(token);
});

after(async () => app.close());

test("PE vence o acompanhamento aos 14 dias e imóvel residencial não usa essa cadência", () => {
  assert.equal(
    strategicInspectionStatus({
      propertyType: "PONTO_ESTRATEGICO",
      lastInspectionDate: "2026-12-01",
      asOfDate: "2026-12-14",
    }),
    "EM_DIA",
  );
  assert.equal(
    strategicInspectionStatus({
      propertyType: "PONTO_ESTRATEGICO",
      lastInspectionDate: "2026-12-01",
      asOfDate: "2026-12-15",
    }),
    "VENCIDO",
  );
  assert.equal(
    strategicInspectionStatus({
      propertyType: "RESIDENCIAL",
      lastInspectionDate: "2026-12-01",
      asOfDate: "2027-01-01",
    }),
    "NAO_APLICAVEL",
  );
  assert.equal(
    strategicInspectionStatus({
      propertyType: "PONTO_ESTRATEGICO",
      asOfDate: "2026-12-15",
    }),
    "NO_HISTORICO",
  );
});

test("saneamento vincula pendência ao território e mantém histórico de acompanhamento", async () => {
  const territories = database.api.territorios.filter(
    (item) => item.municipalityId === "lagoa-de-itaenga",
  );
  const territory = territories.find((item) => item.id === "centro");
  assert.ok(territory);
  const invalid = await app.inject({
    method: "POST",
    url: "/v1/lagoa-de-itaenga/saneamento",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    payload: JSON.stringify({
      tipo: "Foco ambiental",
      endereco: "Rua A, 1",
      territorioId: "territorio-de-outro-municipio",
      responsavel: "Equipe",
      prazo: "2026-12-20",
    }),
  });
  assert.equal(invalid.statusCode, 404);
  const created = await app.inject({
    method: "POST",
    url: "/v1/lagoa-de-itaenga/saneamento",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    payload: JSON.stringify({
      tipo: "Foco ambiental",
      endereco: "Rua A, 1",
      territorioId: territory.id,
      responsavel: "Equipe",
      prazo: "2026-12-20",
      observacoes: "vistoria inicial",
    }),
  });
  assert.equal(created.statusCode, 201, created.body);
  const id = (created.json() as { data: { id: string } }).data.id;
  for (const status of ["EM_TRATATIVA", "RESOLVIDO"]) {
    const response = await app.inject({
      method: "PATCH",
      url: `/v1/lagoa-de-itaenga/saneamento/${id}/status`,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      payload: JSON.stringify({
        status,
        observacao:
          status === "RESOLVIDO"
            ? "vistoria de encerramento registrada"
            : "equipe em atendimento",
      }),
    });
    assert.equal(response.statusCode, 200, response.body);
  }
  const row = database.relational.findById(
    "ocorrencia",
    id,
    "lagoa-de-itaenga",
  );
  assert.equal(row?.territorio_id, territory.id);
  assert.equal(row?.status_atual, "RESOLVIDO");
  assert.equal((row?.historico as unknown[]).length, 3);
});
