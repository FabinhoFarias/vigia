import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import type {
  FieldVisitDTO,
  LaboratorySampleDTO,
  SanitationPointDTO,
  SectorPropertyDTO,
} from "../../../app/api/contracts";
import { createInMemoryDependencies } from "../../hosts/hybrid-composition";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let app: FastifyInstance;
let token = "";

async function get(path: string) {
  const response = await app.inject({
    method: "GET",
    url: path,
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(response.statusCode, 200, `${path}: ${response.body}`);
  return response.json() as { data: unknown };
}

const hasFields = (value: unknown, fields: readonly string[]) => {
  assert.ok(value && typeof value === "object");
  for (const field of fields)
    assert.ok(field in value, `campo ausente no contrato BFF: ${field}`);
};

before(async () => {
  const { buildApp } = await import("../../server/fastify-app");
  app = await buildApp(createInMemoryDependencies());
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
  assert.equal(login.statusCode, 200);
  token =
    login.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? "";
  assert.ok(token);
});

after(async () => app.close());

test("respostas principais da API mantêm os campos consumidos pelos contratos BFF", async () => {
  const [report, visits, stock, samples, territories, properties, sanitation] =
    await Promise.all([
      get("/v1/lagoa-de-itaenga/relatorios/diario"),
      get("/v1/lagoa-de-itaenga/visitas"),
      get("/v1/lagoa-de-itaenga/estoque"),
      get("/v1/lagoa-de-itaenga/amostras"),
      get("/v1/lagoa-de-itaenga/territorios"),
      get("/v1/lagoa-de-itaenga/imoveis?page=1&limit=10"),
      get("/v1/lagoa-de-itaenga/saneamento"),
    ]);
  hasFields(report.data, ["data", "visitas", "rows", "totals", "metadata"]);
  const visit = (visits.data as FieldVisitDTO[])[0];
  const property = (properties.data as SectorPropertyDTO[])[0];
  const sample = (samples.data as LaboratorySampleDTO[])[0];
  const stockItem = (stock.data as Array<Record<string, unknown>>)[0];
  const territory = (territories.data as Array<Record<string, unknown>>)[0];
  const sanitationItem = (sanitation.data as SanitationPointDTO[])[0];
  hasFields(visit, ["id", "acesso", "dataAtividade", "formulario"]);
  hasFields(visit.formulario, [
    "depositos",
    "imovelInspecionado",
    "quantidadeTubitos",
  ]);
  hasFields(property, [
    "id",
    "tipo",
    "logradouro",
    "quarteirao",
    "coordenadas",
    "ultimaVisita",
    "visitasPorCiclo",
  ]);
  hasFields(sample, [
    "id",
    "code",
    "status",
    "property",
    "visitId",
    "tubeCount",
    "result",
  ]);
  hasFields(stockItem, ["id", "nome", "saldo", "unidade"]);
  hasFields(territory, ["id", "name", "city", "district"]);
  if (sanitationItem)
    hasFields(sanitationItem, [
      "id",
      "tipo",
      "endereco",
      "bairro",
      "prazo",
      "status",
    ]);
});
