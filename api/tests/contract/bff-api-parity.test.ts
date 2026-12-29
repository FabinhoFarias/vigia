import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import type {
  FieldVisitDTO,
  LaboratorySampleDTO,
  SanitationPointDTO,
  SectorPropertyDTO,
  TaskDTO,
  VisitOccurrenceDTO,
} from "../../../app/api/contracts";
import { createInMemoryDependencies } from "../../hosts/hybrid-composition";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let app: FastifyInstance;
let token = "";
let adminToken = "";
let aceToken = "";
let laboratoryToken = "";

async function get(path: string, accessToken = token) {
  const response = await app.inject({
    method: "GET",
    url: path,
    headers: { authorization: `Bearer ${accessToken}` },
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
  const adminLogin = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers: { "content-type": "application/json" },
    payload: JSON.stringify({
      email: "admin@vigia.local",
      password: "vigia123",
      role: "ADMIN",
    }),
  });
  assert.equal(adminLogin.statusCode, 200);
  adminToken =
    adminLogin.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? "";
  assert.ok(adminToken);
  const aceLogin = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers: { "content-type": "application/json" },
    payload: JSON.stringify({
      email: "agente_campo@vigia.local",
      password: "vigia123",
      role: "AGENTE_CAMPO",
    }),
  });
  assert.equal(aceLogin.statusCode, 200);
  aceToken =
    aceLogin.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? "";
  assert.ok(aceToken);
  const laboratoryLogin = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers: { "content-type": "application/json" },
    payload: JSON.stringify({
      email: "laboratorista@vigia.local",
      password: "vigia123",
      role: "LABORATORISTA",
    }),
  });
  assert.equal(laboratoryLogin.statusCode, 200);
  laboratoryToken =
    laboratoryLogin.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? "";
  assert.ok(laboratoryToken);
});

test("ficha do imóvel mantém paridade de privacidade e retorna responsáveis autorizados", async () => {
  const current = await get(
    "/v1/lagoa-de-itaenga/configuracao-municipal",
    adminToken,
  );
  const configuration = (
    current.data as {
      residentPrivacy: Record<string, unknown>;
    }
  ).residentPrivacy;
  const enabled = {
    ...configuration,
    exibirDadosMoradorParaAce: true,
    mascararCpfParaAce: true,
    horarioInicio: "00:00",
    horarioFim: "23:59",
    diasPermitidos: ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"],
  };
  const update = await app.inject({
    method: "PUT",
    url: "/v1/lagoa-de-itaenga/configuracao-municipal",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    payload: JSON.stringify(enabled),
  });
  assert.equal(update.statusCode, 200, update.body);

  const detail = await get(
    "/v1/lagoa-de-itaenga/imoveis/property-1?now=2026-12-16T12%3A00%3A00.000Z",
    aceToken,
  );
  hasFields(detail.data, [
    "moradoresResponsaveis",
    "moradorResponsavel",
    "statusConsultaMoradores",
    "exibirDadosMoradorParaAce",
    "mascararCpfParaAce",
    "fonteAtualizadaEm",
    "dadosDemonstrativos",
  ]);
  const property = detail.data as SectorPropertyDTO;
  assert.equal(property.statusConsultaMoradores, "DISPONIVEL");
  assert.equal(property.moradoresResponsaveis?.length, 2);
  assert(
    property.moradoresResponsaveis?.every(
      (resident) => resident.visivel && resident.nomeCompleto && resident.cpf,
    ),
  );
  assert.equal(property.moradorResponsavel?.visivel, true);
  assert.equal(property.dadosDemonstrativos, true);
});

test("GET da configuração municipal expõe o modelo completo do banco/API", async () => {
  const response = await get(
    "/v1/lagoa-de-itaenga/configuracao-municipal",
    adminToken,
  );
  hasFields(response.data, [
    "municipalityId",
    "municipio",
    "ibgeCode",
    "state",
    "status",
    "secretariats",
    "units",
    "modules",
    "branding",
    "parameters",
    "catalogs",
    "territoryCount",
    "productCount",
    "residentPrivacy",
    "origem",
  ]);
});

test("Laboratorista recebe somente a identidade visual municipal para o workspace", async () => {
  const response = await get(
    "/v1/lagoa-de-itaenga/configuracao-municipal",
    laboratoryToken,
  );
  hasFields(response.data, ["branding"]);
  assert.equal("modules" in (response.data as object), false);
  assert.equal("residentPrivacy" in (response.data as object), false);
});

test("ocorrência de visita mantém paridade entre payload e DTO retornado", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/v1/lagoa-de-itaenga/visitas/visita-seed-1/ocorrencias",
    headers: {
      authorization: `Bearer ${aceToken}`,
      "content-type": "application/json",
    },
    payload: {
      tipo: "Água parada",
      categoria: "Água parada",
      descricao: "Recipiente com água no quintal.",
      risco: "MEDIO",
    },
  });
  assert.equal(response.statusCode, 201, response.body);
  const occurrence = response.json().data as VisitOccurrenceDTO;
  assert.equal(occurrence.visitId, "visita-seed-1");
  assert.equal(occurrence.municipalityId, "lagoa-de-itaenga");
  assert.equal(occurrence.tipo, "Água parada");
  assert.equal(occurrence.categoria, "Água parada");
  assert.equal(occurrence.risco, "MEDIO");
  assert.ok(occurrence.id);
  assert.ok(occurrence.createdAt);
});

test("tarefas mantém paridade do DTO entre API e BFF, inclusive origem", async () => {
  const identity = await get("/v1/lagoa-de-itaenga/auth/me", aceToken);
  const assigneeId = (identity.data as { id: string }).id;
  const blocks = await get("/v1/lagoa-de-itaenga/quarteiroes", token);
  const territoryOriginId = (
    blocks.data as Array<{ id: string; aceId?: string }>
  ).find((block) => block.aceId === assigneeId)?.id;
  assert.ok(territoryOriginId, "fixture deve atribuir um bloco ao ACE");
  const response = await app.inject({
    method: "POST",
    url: "/v1/lagoa-de-itaenga/tarefas",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    payload: {
      cycleId: "ciclo-2026-6",
      title: "Conferir divergência territorial",
      description: "Registrar a conferência do quarteirão.",
      assigneeId,
      dueDate: "2026-12-30",
      priority: "HIGH",
      originType: "TERRITORY_DIVERGENCE",
      originId: territoryOriginId,
    },
  });
  assert.equal(response.statusCode, 201, response.body);
  const task = response.json().data as TaskDTO;
  hasFields(task, [
    "id",
    "municipalityId",
    "cycleId",
    "title",
    "description",
    "assigneeId",
    "createdById",
    "dueDate",
    "priority",
    "originType",
    "originId",
    "status",
    "createdAt",
    "updatedAt",
  ]);
  assert.equal(task.originType, "TERRITORY_DIVERGENCE");
  assert.equal(task.originId, territoryOriginId);
  assert.equal(task.status, "OPEN");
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
