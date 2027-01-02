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
import type { MunicipalAdminConfigurationReadModel } from "../../core/application/ports/municipal-admin-configuration-reader";
import type { UpdateMunicipalAdminConfigurationInput } from "../../core/application/municipal-admin-configuration-operations";
import { createInMemoryDependencies } from "../../hosts/hybrid-composition";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let app: FastifyInstance;
let token = "";
let adminToken = "";
let aceToken = "";
let laboratoryToken = "";
let municipalConfiguration: MunicipalAdminConfigurationReadModel;
type InMemoryReadCache = NonNullable<
  ReturnType<typeof createInMemoryDependencies>["readCache"]
>;
let readCache: InMemoryReadCache;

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
  // Esta suíte valida a composição mockada e nunca deve alcançar um banco real.
  for (const name of [
    "DATABASE_URL",
    "MIGRATION_DATABASE_URL",
    "POSTGRES_PRISMA_URL",
    "POSTGRES_URL",
    "POSTGRES_URL_NON_POOLING",
  ])
    Reflect.deleteProperty(process.env, name);
  const dependencies = createInMemoryDependencies();
  assert.ok(dependencies.readCache, "cache de leitura deve estar configurado");
  readCache = dependencies.readCache;
  municipalConfiguration = {
    municipalityId: "lagoa-de-itaenga",
    municipio: "Lagoa de Itaenga",
    ibgeCode: "2608503",
    state: null,
    status: "ATIVO",
    secretariats: [],
    units: [],
    modules: [],
    branding: null,
    parameters: null,
    territoryCount: 0,
    productCount: 0,
    catalogs: [],
  };
  dependencies.municipalAdminConfigurationReader = {
    readMunicipalityIdentity: async (municipalityId) => ({
      municipalityId,
      municipio: municipalConfiguration.municipio,
      state: municipalConfiguration.state,
    }),
    readBranding: async () =>
      municipalConfiguration.branding
        ? { primaryColor: municipalConfiguration.branding.primaryColor }
        : null,
    read: async () => municipalConfiguration,
  };
  dependencies.municipalAdminConfigurationOperations = {
    update: async (
      municipalityId: string,
      actor: { id: string; isPlatformAdmin: boolean },
      input: UpdateMunicipalAdminConfigurationInput,
    ) => {
      assert.equal(actor.isPlatformAdmin, false);
      municipalConfiguration = {
        ...municipalConfiguration,
        municipalityId,
        municipio: input.municipio,
        secretariats: input.secretariats.map((item, index) => ({
          id: item.id ?? `secretaria-${index + 1}`,
          name: item.name,
          active: item.active,
        })),
        units: input.units.map((item, index) => ({
          ...item,
          id: item.id ?? `unidade-${index + 1}`,
        })),
        modules: [],
        branding: input.branding,
        parameters: input.parameters,
      };
    },
  } as never;
  app = await buildApp(dependencies);
  const demoSession = async (email: string, role: string) => {
    const session = await dependencies.identity.authenticateDemoUser({
      email,
      password: "vigia123",
      role,
      clientType: "WEB",
    });
    assert.ok(session);
    return session.accessToken;
  };
  token = await demoSession("gestor@vigia.local", "GESTOR");
  assert.ok(token);
  adminToken = await demoSession("admin@vigia.local", "ADMIN");
  assert.ok(adminToken);
  aceToken = await demoSession("agente_campo@vigia.local", "AGENTE_CAMPO");
  assert.ok(aceToken);
  laboratoryToken = await demoSession(
    "laboratorista@vigia.local",
    "LABORATORISTA",
  );
  assert.ok(laboratoryToken);
});

test("API responde com cache privado e correlação em requisições autorizadas", async () => {
  const response = await app.inject({
    method: "GET",
    url: "/v1/lagoa-de-itaenga/contexto-municipal",
    headers: {
      authorization: `Bearer ${token}`,
      "x-request-id": "contract-request-123",
      "x-vigia-instance-host": "vigia.test",
    },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["x-request-id"], "contract-request-123");
  assert.match(String(response.headers["cache-control"]), /private.*no-store/);
  assert.match(String(response.headers.vary), /Authorization/);
  assert.match(String(response.headers.vary), /X-Vigia-Instance-Host/);
});

test("invalidação da API limpa apenas o cache da prefeitura autenticada", async () => {
  await readCache.set(
    "tenant-current",
    { value: 1 },
    { tenantId: "lagoa-de-itaenga" },
  );
  await readCache.set("tenant-other", { value: 2 }, { tenantId: "recife" });
  const response = await app.inject({
    method: "POST",
    url: "/v1/lagoa-de-itaenga/cache/invalidate",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(await readCache.get("tenant-current"), undefined);
  assert.deepEqual(await readCache.get("tenant-other"), { value: 2 });
});

test("contexto municipal lê apenas a identidade institucional para perfis de campo e gestão", async () => {
  const response = await get("/v1/lagoa-de-itaenga/contexto-municipal", token);
  assert.deepEqual(response.data, {
    municipalityId: "lagoa-de-itaenga",
    municipio: "Lagoa de Itaenga",
    state: null,
  });
  const deniedFullConfiguration = await app.inject({
    method: "GET",
    url: "/v1/lagoa-de-itaenga/configuracao-municipal",
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(deniedFullConfiguration.statusCode, 403);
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

test("PUT completo da configuração municipal grava todo o DTO apenas para ADMIN", async () => {
  const payload = {
    municipio: "Lagoa de Itaenga Atualizada",
    secretariats: [
      {
        id: "10000000-0000-4000-8000-000000000001",
        name: "Saúde",
        active: true,
      },
    ],
    units: [
      {
        name: "Vigilância Ambiental",
        type: "VIGILANCIA",
        active: true,
        secretariaId: "10000000-0000-4000-8000-000000000001",
      },
    ],
    modules: [],
    branding: { shortName: "Lagoa", primaryColor: "#0057B8" },
    parameters: {
      cycleDays: 60,
      strategicInspectionDays: 15,
      defaultZone: "Urbana",
      epidemiologicalWeekStart: "Domingo",
    },
    residentPrivacy: {
      exibirDadosMoradorParaAce: true,
      mascararCpfParaAce: true,
      horarioInicio: "07:00",
      horarioFim: "17:00",
      diasPermitidos: ["SEG", "TER", "QUA", "QUI", "SEX"],
      fusoHorario: "America/Recife",
      vigenciaAtiva: true,
      excecoesAceIds: [],
    },
  };
  const denied = await app.inject({
    method: "PUT",
    url: "/v1/lagoa-de-itaenga/configuracao-municipal",
    headers: {
      authorization: `Bearer ${aceToken}`,
      "content-type": "application/json",
    },
    payload,
  });
  assert.equal(denied.statusCode, 403);

  const response = await app.inject({
    method: "PUT",
    url: "/v1/lagoa-de-itaenga/configuracao-municipal",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    payload,
  });
  assert.equal(response.statusCode, 200, response.body);
  const data = response.json().data as MunicipalAdminConfigurationReadModel & {
    residentPrivacy: Record<string, unknown>;
  };
  assert.equal(data.municipio, payload.municipio);
  assert.equal(data.secretariats[0]?.name, "Saúde");
  assert.equal(data.units[0]?.name, "Vigilância Ambiental");
  assert.deepEqual(data.branding, payload.branding);
  assert.deepEqual(data.parameters, payload.parameters);
  assert.equal(data.residentPrivacy.exibirDadosMoradorParaAce, true);
});

test("PUT municipal aceita salvar as demais seções sem política de moradores", async () => {
  const response = await app.inject({
    method: "PUT",
    url: "/v1/lagoa-de-itaenga/configuracao-municipal",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    payload: {
      municipio: "Prefeitura de Teste sem política",
      secretariats: [],
      units: [],
      modules: [],
      branding: { shortName: "Prefeitura de Teste", primaryColor: "#0057B8" },
      parameters: null,
    },
  });

  assert.equal(response.statusCode, 200, response.body);
  assert.equal(
    response.json().data.municipio,
    "Prefeitura de Teste sem política",
  );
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
