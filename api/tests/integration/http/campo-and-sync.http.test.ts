import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { IdentityUseCases } from "@/api/backend/application/use-cases/identity-use-cases";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let buildApp: typeof import("@/api/server/fastify-app").buildApp;
let createMockApiDependencies: typeof import("@/api/backend/composition/api-dependencies").createMockApiDependencies;

let api: FastifyInstance;
const baseUrl = "http://api.test";
const tokens = new Map<string, string>();

async function injectResponse(
  app: FastifyInstance,
  url: string,
  options: RequestInit = {},
) {
  const target = new URL(url, baseUrl);
  const reply = await app.inject({
    method: options.method ?? "GET",
    url: `${target.pathname}${target.search}`,
    headers: Object.fromEntries(new Headers(options.headers).entries()),
    ...(options.body ? { payload: options.body as string } : {}),
  });
  return new Response(
    [204, 205, 304].includes(reply.statusCode) ? null : reply.body,
    {
    status: reply.statusCode,
    headers: new Headers(reply.headers as HeadersInit),
    },
  );
}

function accessTokenFromCookie(response: Response) {
  const setCookie = response.headers.get("set-cookie") ?? "";
  const token = setCookie.match(/(?:^|,\s*)vigia_access_token=([^;]+)/)?.[1];
  assert.ok(token, "login deve entregar JWT somente em cookie");
  assert.match(setCookie, /httponly/i, "cookie de sessão deve ser HttpOnly");
  return token;
}

function municipalityFromToken(token: string) {
  const payload = token.split(".")[1];
  assert.ok(payload, "JWT deve conter payload");
  const claims = JSON.parse(
    Buffer.from(payload, "base64url").toString("utf8"),
  ) as { municipalityId?: string };
  assert.ok(claims.municipalityId, "JWT deve conter municipalityId");
  return claims.municipalityId;
}

function scopedPath(path: string, token?: string) {
  if (!token || path === "/health" || path === "/v1/auth/login") return path;
  return path.replace(
    /^\/v1(?=\/)/,
    `/v1/${encodeURIComponent(municipalityFromToken(token))}`,
  );
}

async function request(
  path: string,
  options: RequestInit = {},
  role: string | null = "GESTOR",
) {
  const roleToken = role ? tokens.get(role) : undefined;
  const explicitAuthorization = new Headers(options.headers).get(
    "Authorization",
  );
  const explicitToken = explicitAuthorization?.startsWith("Bearer ")
    ? explicitAuthorization.slice(7)
    : undefined;
  const effectiveToken = explicitToken ?? roleToken;
  return injectResponse(api, `${baseUrl}${scopedPath(path, effectiveToken)}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(roleToken ? { Authorization: `Bearer ${roleToken}` } : {}),
      ...options.headers,
    },
  });
}

async function login(role: string) {
  const response = await request("/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: `${role.toLowerCase()}@vigia.local`,
      password: "vigia123",
      role,
    }),
  });
  assert.equal(response.status, 200, `login ${role}`);
  const body = (await response.json()) as { data: Record<string, unknown> };
  assert.equal("accessToken" in body.data, false, "JWT não pode estar no JSON");
  tokens.set(role, accessTokenFromCookie(response));
}

async function loginRecife() {
  const response = await request("/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: "gestor@recife.vigia.local",
      password: "vigia123",
      role: "GESTOR",
    }),
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as { data: Record<string, unknown> };
  assert.equal("accessToken" in body.data, false);
  recifeAuthToken = accessTokenFromCookie(response);

  const aceResponse = await request("/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: "ace@recife.vigia.local",
      password: "vigia123",
      role: "AGENTE_CAMPO",
    }),
  });
  assert.equal(aceResponse.status, 200);
  const aceBody = (await aceResponse.json()) as {
    data: Record<string, unknown>;
  };
  assert.equal("accessToken" in aceBody.data, false);
  recifeAceToken = accessTokenFromCookie(aceResponse);

  const laboratoryResponse = await request("/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: "laboratorista@recife.vigia.local",
      password: "vigia123",
      role: "LABORATORISTA",
    }),
  });
  assert.equal(laboratoryResponse.status, 200);
  const laboratoryBody = (await laboratoryResponse.json()) as {
    data: Record<string, unknown>;
  };
  assert.equal("accessToken" in laboratoryBody.data, false);
  recifeLaboratoryToken = accessTokenFromCookie(laboratoryResponse);
}

let recifeAuthToken = "";
let recifeAceToken = "";
let recifeLaboratoryToken = "";

async function requestWithToken(
  path: string,
  token: string,
  options: RequestInit = {},
) {
  return injectResponse(api, `${baseUrl}${scopedPath(path, token)}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
}

async function requestWithUnscopedPath(
  path: string,
  token: string,
  options: RequestInit = {},
) {
  return injectResponse(api, `${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
}

before(async () => {
  ({ buildApp } = await import("@/api/server/fastify-app"));
  ({ createMockApiDependencies } = await import(
    "@/api/backend/composition/api-dependencies"
  ));
  api = await buildApp(createMockApiDependencies());
  await login("GESTOR");
  await login("ADMIN");
  await login("AGENTE_CAMPO");
  await login("LABORATORISTA");
  await login("DIGITADOR");
  await login("EPIDEMIOLOGISTA");
  await loginRecife();
});

after(async () => api.close());

describe("VIGIA+ API — segurança e contratos", () => {
  test("ciclos bimestrais anteriores têm visitas e histórico por imóvel", async () => {
      const cyclesResponse = await request("/v1/planejamento/ciclos?ano=2026");
      assert.equal(cyclesResponse.status, 200);
      const cyclesBody = (await cyclesResponse.json()) as {
        data: Array<{ id: string; status: string }>;
      };
      for (let cycleNumber = 1; cycleNumber <= 6; cycleNumber += 1) {
        const cycleId = `ciclo-2026-${cycleNumber}`;
        assert.ok(cyclesBody.data.some((cycle) => cycle.id === cycleId));
        const visitsResponse = await request(`/v1/visitas?cicloId=${cycleId}`);
        assert.equal(visitsResponse.status, 200);
        const visitsBody = (await visitsResponse.json()) as {
          data: Array<{
            imovelId: string;
            dataAtividade: string;
            cicloId: string;
            formulario: { depositos: Record<string, number> };
          }>;
        };
        assert.ok(
          visitsBody.data.length > 0,
          `o ciclo ${cycleId} deve ter registros demonstrativos`,
        );
        assert.ok(visitsBody.data.every((visit) => visit.cicloId === cycleId));
        assert.ok(
          visitsBody.data.every((visit) =>
            /^2026-\d{2}-\d{2}$/.test(visit.dataAtividade),
          ),
        );
        assert.ok(
          visitsBody.data.every((visit) =>
            ["A1", "A2", "B", "C", "D1", "D2", "E"].every((deposit) =>
              Number.isFinite(visit.formulario.depositos[deposit]),
            ),
          ),
        );
      }
  
      const propertiesResponse = await request("/v1/imoveis");
      assert.equal(propertiesResponse.status, 200);
      const propertiesBody = (await propertiesResponse.json()) as {
        data: Array<{
          visitasPorCiclo?: Record<string, { dataAtividade: string } | null>;
        }>;
      };
      assert.ok(propertiesBody.data.length > 1000);
      assert.ok(
        propertiesBody.data.some(
          (property) => property.visitasPorCiclo?.["2026-1"],
        ),
        "a lista deve expor visita histórica para seleção de ciclo",
      );
    });

  test("visitas são idempotentes e conflito de conteúdo retorna 409", async () => {
      const payload = {
        imovelId: "property-1",
        cicloId: "ciclo-2026-6",
        acesso: "REALIZADO",
        operationUuid: "visit-idempotency-contract-01",
      };
      const first = await request(
        "/v1/visitas",
        { method: "POST", body: JSON.stringify(payload) },
        "AGENTE_CAMPO",
      );
      assert.equal(first.status, 201);
      const firstBody = (await first.json()) as {
        data: { id: string };
        idempotentReplay?: boolean;
      };
      assert.equal(firstBody.idempotentReplay, false);
  
      const replay = await request(
        "/v1/visitas",
        { method: "POST", body: JSON.stringify(payload) },
        "AGENTE_CAMPO",
      );
      assert.equal(replay.status, 200);
      const replayBody = (await replay.json()) as {
        data: { id: string };
        idempotentReplay: boolean;
      };
      assert.equal(replayBody.data.id, firstBody.data.id);
      assert.equal(replayBody.idempotentReplay, true);
  
      const conflict = await request(
        "/v1/visitas",
        {
          method: "POST",
          body: JSON.stringify({ ...payload, acesso: "RECUSA" }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(conflict.status, 409);
      const conflictBody = (await conflict.json()) as {
        error: { code: string };
      };
      assert.equal(conflictBody.error.code, "IDEMPOTENCY_CONFLICT");
    });

  test("sincronização repete o resultado e detecta reenvio divergente", async () => {
      const payload = {
        operationUuid: "sync-idempotency-contract-01",
        tipo: "VISITA",
        registroId: "visita-contract-01",
      };
      const first = await request(
        "/v1/sincronizacao",
        { method: "POST", body: JSON.stringify(payload) },
        "AGENTE_CAMPO",
      );
      assert.equal(first.status, 201);
      const firstBody = (await first.json()) as { data: { id: string } };
  
      const replay = await request(
        "/v1/sincronizacao",
        { method: "POST", body: JSON.stringify(payload) },
        "AGENTE_CAMPO",
      );
      assert.equal(replay.status, 200);
      const replayBody = (await replay.json()) as {
        data: { id: string };
        idempotentReplay: boolean;
      };
      assert.equal(replayBody.data.id, firstBody.data.id);
      assert.equal(replayBody.idempotentReplay, true);
  
      const conflict = await request(
        "/v1/sincronizacao",
        {
          method: "POST",
          body: JSON.stringify({ ...payload, registroId: "outro-registro" }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(conflict.status, 409);
      const conflictBody = (await conflict.json()) as {
        error: { code: string };
      };
      assert.equal(conflictBody.error.code, "IDEMPOTENCY_CONFLICT");
    });

  test("cobertura ACE conta imóveis únicos da área somente no ciclo solicitado", async () => {
      const currentResponse = await requestWithToken(
        "/v1/cobertura/aces?cicloId=ciclo-2026-6",
        tokens.get("GESTOR")!,
      );
      assert.equal(currentResponse.status, 200);
      const currentBody = (await currentResponse.json()) as {
        data: Array<{
          id: string;
          funcao: string;
          atribuidos: number;
          visitados: number;
          cobertura: number;
        }>;
      };
      const currentCoverage = new Map(
        currentBody.data
          .filter((ace) => ace.funcao === "CAMPO")
          .map((ace) => [ace.id, ace]),
      );
      assert.deepEqual(
        ["u-4", "u-5", "u-8", "u-10"].map(
          (id) => currentCoverage.get(id)?.cobertura,
        ),
        [95, 99, 98, 90],
      );
      for (const ace of currentCoverage.values()) {
        assert.ok(ace.atribuidos > 0);
        assert.ok(ace.visitados <= ace.atribuidos);
        assert.ok(ace.cobertura >= 0 && ace.cobertura <= 100);
      }
  
      const previousResponse = await requestWithToken(
        "/v1/cobertura/aces?cicloId=ciclo-2026-5",
        tokens.get("GESTOR")!,
      );
      assert.equal(previousResponse.status, 200);
      const previousBody = (await previousResponse.json()) as {
        data: Array<{
          id: string;
          funcao: string;
          atribuidos: number;
          visitados: number;
          cobertura: number;
        }>;
      };
      for (const ace of previousBody.data.filter(
        (item) => item.funcao === "CAMPO",
      )) {
        assert.ok(ace.visitados <= ace.atribuidos);
        assert.ok(ace.cobertura >= 0 && ace.cobertura <= 100);
      }
    });

  test("escopa visitas e atribuições pelo tenant, mesmo quando ids do quarteirão se repetem", async () => {
      const lagoa = tokens.get("GESTOR")!;
      const recifeAssignments = await requestWithToken(
        "/v1/atribuicoes",
        recifeAuthToken,
      );
      const recifeRows = (await recifeAssignments.json()) as {
        data: Array<{
          municipalityId: string;
          quarteiraoId: string;
          cicloId: string;
        }>;
      };
      assert.ok(recifeRows.data.length >= 91);
      assert.ok(
        recifeRows.data.every(
          (row) =>
            row.municipalityId === "recife" &&
            row.cicloId === "recife-ciclo-2026-6",
        ),
      );
      const recifeBlockOneBefore = recifeRows.data.find(
        (row) => row.quarteiraoId === "quarteirao-1",
      );
  
      const writeLagoa = await requestWithToken("/v1/atribuicoes", lagoa, {
        method: "POST",
        body: JSON.stringify({
          quarteiraoId: "quarteirao-1",
          aceId: "u-5",
          cicloId: "ciclo-2026-6",
        }),
      });
      assert.equal(writeLagoa.status, 201);
      const crossAceAssignment = await requestWithToken(
        "/v1/atribuicoes",
        lagoa,
        {
          method: "POST",
          body: JSON.stringify({
            quarteiraoId: "quarteirao-2",
            aceId: "recife-u-4",
            cicloId: "ciclo-2026-6",
          }),
        },
      );
      assert.equal(crossAceAssignment.status, 404);
      const malformedBlockAssignment = await requestWithToken(
        "/v1/atribuicoes",
        lagoa,
        {
          method: "POST",
          body: JSON.stringify({
            quarteiraoId: "quarteirao-1-extra2",
            aceId: "u-5",
            cicloId: "ciclo-2026-6",
          }),
        },
      );
      assert.equal(malformedBlockAssignment.status, 404);
      const readRecifeAgain = await requestWithToken(
        "/v1/atribuicoes",
        recifeAuthToken,
      );
      const rowsAgain = (await readRecifeAgain.json()) as {
        data: Array<{ quarteiraoId: string; aceId: string }>;
      };
      assert.deepEqual(
        rowsAgain.data.find((row) => row.quarteiraoId === "quarteirao-1"),
        recifeBlockOneBefore,
        "atribuir o quarteirão 1 em Lagoa não pode alterar a atribuição de Recife",
      );
  
      const lagoaVisits = await requestWithToken("/v1/visitas", lagoa);
      const recifeVisits = await requestWithToken("/v1/visitas", recifeAuthToken);
      const lv = (await lagoaVisits.json()) as {
        data: Array<{ municipalityId: string }>;
      };
      const rv = (await recifeVisits.json()) as {
        data: Array<{ municipalityId: string }>;
      };
      assert.ok(
        lv.data.length > 0 &&
          lv.data.every((visit) => visit.municipalityId === "lagoa-de-itaenga"),
      );
      assert.ok(rv.data.length > 0);
      assert.ok(rv.data.every((visit) => visit.municipalityId === "recife"));
  
      const created = await requestWithToken("/v1/visitas", recifeAceToken, {
        method: "POST",
        body: JSON.stringify({
          imovelId: "property-3001",
          acesso: "REALIZADO",
          cicloId: "recife-ciclo-2026-6",
          municipalityId: "lagoa-de-itaenga",
          aceId: "u-4",
        }),
      });
      assert.equal(created.status, 201);
      const createdVisit = (await created.json()) as {
        data: { municipalityId: string; aceId: string; cicloId: string };
      };
      assert.equal(createdVisit.data.municipalityId, "recife");
      assert.equal(createdVisit.data.aceId, "recife-u-4");
      assert.equal(createdVisit.data.cicloId, "recife-ciclo-2026-6");
      const recifeVisitsAfter = await requestWithToken(
        "/v1/visitas",
        recifeAceToken,
      );
      const afterBody = (await recifeVisitsAfter.json()) as {
        data: Array<{ municipalityId: string }>;
      };
      assert.ok(
        afterBody.data.length > 0 &&
          afterBody.data.every((visit) => visit.municipalityId === "recife"),
      );
    });

  test("rejeita referências cruzadas em escritas e consultas por identificador", async () => {
      const lagoaManager = tokens.get("GESTOR")!;
      const lagoaAce = tokens.get("AGENTE_CAMPO")!;
      for (const path of [
        "/v1/cobertura?cicloId=recife-ciclo-2026-6",
        "/v1/cobertura/aces?cicloId=recife-ciclo-2026-6",
        "/v1/cobertura/territorios?cicloId=recife-ciclo-2026-6",
        "/v1/relatorios/diario?cicloId=recife-ciclo-2026-6",
        "/v1/relatorios/semanal?cicloId=recife-ciclo-2026-6",
        "/v1/relatorios/ciclo?cicloId=recife-ciclo-2026-6",
        "/v1/visitas?cicloId=recife-ciclo-2026-6",
        "/v1/retornos?cicloId=recife-ciclo-2026-6",
        "/v1/usuarios/aces/u-4/historico?cicloId=recife-ciclo-2026-6",
      ]) {
        assert.equal(
          (await requestWithToken(path, lagoaManager)).status,
          404,
          path,
        );
      }
      assert.equal(
        (await requestWithToken("/v1/imoveis/property-3001", recifeAuthToken))
          .status,
        200,
      );
      assert.equal(
        (await requestWithToken("/v1/imoveis/property-3001", lagoaManager))
          .status,
        404,
      );
  
      const recifeVisitsResponse = await requestWithToken(
        "/v1/visitas",
        recifeAuthToken,
      );
      const recifeVisitsBody = (await recifeVisitsResponse.json()) as {
        data: Array<{ id: string }>;
      };
      const foreignVisitId = recifeVisitsBody.data[0]?.id;
      assert.ok(foreignVisitId);
      assert.equal(
        (await requestWithToken(`/v1/visitas/${foreignVisitId}`, lagoaManager))
          .status,
        404,
      );
  
      const lagoaVisitsResponse = await requestWithToken(
        "/v1/visitas",
        lagoaManager,
      );
      const lagoaVisitsBody = (await lagoaVisitsResponse.json()) as {
        data: Array<{ id: string; aceId: string }>;
      };
      const anotherAcesVisit = lagoaVisitsBody.data.find(
        (visit) => visit.aceId !== "u-4",
      );
      assert.ok(anotherAcesVisit);
      assert.equal(
        (
          await requestWithToken(
            `/v1/visitas/${anotherAcesVisit.id}/ocorrencias`,
            lagoaAce,
            {
              method: "POST",
              body: JSON.stringify({ tipo: "RISCO_AMBIENTAL" }),
            },
          )
        ).status,
        404,
      );
      for (const suffix of ["ocorrencias", "anexos"]) {
        const response = await requestWithToken(
          `/v1/visitas/${foreignVisitId}/${suffix}`,
          lagoaAce,
          {
            method: "POST",
            body: JSON.stringify({
              municipalityId: "recife",
              visitId: foreignVisitId,
              ...(suffix === "ocorrencias"
                ? { tipo: "RISCO_AMBIENTAL" }
                : {
                    nome: "foto.jpg",
                    tipoMime: "image/jpeg",
                    tamanhoBytes: 1000,
                  }),
            }),
          },
        );
        assert.equal(response.status, 404, suffix);
      }
      assert.equal(
        (
          await requestWithToken("/v1/visitas", recifeAceToken, {
            method: "POST",
            body: JSON.stringify({
              imovelId: "property-1",
              cicloId: "recife-ciclo-2026-6",
            }),
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await requestWithToken("/v1/retornos", recifeAceToken, {
            method: "POST",
            body: JSON.stringify({
              imovelId: "property-1",
              cicloId: "recife-ciclo-2026-6",
              motivo: "FECHADO",
            }),
          })
        ).status,
        404,
      );
      assert.equal(
        (await requestWithToken("/v1/usuarios/aces/u-4/imoveis", recifeAuthToken))
          .status,
        404,
      );
      assert.equal(
        (
          await requestWithToken(
            "/v1/amostras/amostra-001/resultado",
            recifeLaboratoryToken,
            {
              method: "POST",
              body: JSON.stringify({ resultado: "POSITIVO" }),
            },
          )
        ).status,
        404,
      );
      assert.equal(
        (
          await requestWithToken(
            "/v1/planejamento/ciclos/ciclo-2026-6/acoes",
            recifeAuthToken,
          )
        ).status,
        404,
      );
    });

  test("fluxo de visita mantém leitura após gravação", async () => {
      const created = await request(
        "/v1/visitas",
        {
          method: "POST",
          body: JSON.stringify({
            // O teste de atribuições anterior move o quarteirão 1 para u-5.
            // O imóvel 100 permanece no setor atribuído ao ACE u-4.
            imovelId: "property-100",
            cicloId: "ciclo-2026-6",
          }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(created.status, 201);
      const visit = (await created.json()) as { data: { id: string } };
      const loaded = await request(`/v1/visitas/${visit.data.id}`);
      assert.equal(loaded.status, 200);
      const occurrences = await request(
        `/v1/visitas/${visit.data.id}/ocorrencias`,
      );
      assert.equal(occurrences.status, 200);
      const occurrenceCreated = await request(
        `/v1/visitas/${visit.data.id}/ocorrencias`,
        { method: "POST", body: JSON.stringify({ tipo: "AGUA_PARADA" }) },
        "AGENTE_CAMPO",
      );
      assert.equal(occurrenceCreated.status, 201);
      const attachmentCreated = await request(
        `/v1/visitas/${visit.data.id}/anexos`,
        {
          method: "POST",
          body: JSON.stringify({
            nome: "foto.jpg",
            tipoMime: "image/jpeg",
            tamanhoBytes: 250_000,
          }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(attachmentCreated.status, 201);
      const attachmentBody = (await attachmentCreated.json()) as {
        data: {
          tipoMime: string;
          tamanhoBytes: number;
          status: string;
          storage: { mode: string; contentStored: boolean };
          conteudoBase64?: string;
        };
      };
      assert.equal(attachmentBody.data.tipoMime, "image/jpeg");
      assert.equal(attachmentBody.data.tamanhoBytes, 250_000);
      assert.equal(attachmentBody.data.status, "VALIDADO_MOCK");
      assert.equal(attachmentBody.data.storage.mode, "SIMULADO");
      assert.equal(attachmentBody.data.storage.contentStored, false);
      assert.equal("conteudoBase64" in attachmentBody.data, false);
      const mismatchedAttachment = await request(
        `/v1/visitas/${visit.data.id}/anexos`,
        {
          method: "POST",
          body: JSON.stringify({
            nome: "foto.jpg",
            tipoMime: "image/png",
            tamanhoBytes: 250_000,
          }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(mismatchedAttachment.status, 400);
      const oversizedAttachment = await request(
        `/v1/visitas/${visit.data.id}/anexos`,
        {
          method: "POST",
          body: JSON.stringify({
            nome: "foto.jpg",
            tipoMime: "image/jpeg",
            tamanhoBytes: 6 * 1024 * 1024,
          }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(oversizedAttachment.status, 400);
      const unsupportedAttachment = await request(
        `/v1/visitas/${visit.data.id}/anexos`,
        {
          method: "POST",
          body: JSON.stringify({
            nome: "arquivo.svg",
            tipoMime: "image/svg+xml",
            tamanhoBytes: 250_000,
          }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(unsupportedAttachment.status, 400);
      const pathLikeAttachment = await request(
        `/v1/visitas/${visit.data.id}/anexos`,
        {
          method: "POST",
          body: JSON.stringify({
            nome: "../foto.jpg",
            tipoMime: "image/jpeg",
            tamanhoBytes: 250_000,
          }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(pathLikeAttachment.status, 400);
      const listedAttachments = await request(
        `/v1/visitas/${visit.data.id}/anexos`,
      );
      const listedAttachmentBody = (await listedAttachments.json()) as {
        data: Array<Record<string, unknown>>;
      };
      assert.equal(listedAttachmentBody.data.length, 1);
      assert.equal("conteudoBase64" in listedAttachmentBody.data[0], false);
      const returnCreated = await request(
        "/v1/retornos",
        {
          method: "POST",
          body: JSON.stringify({
            imovelId: "property-100",
            motivo: "FECHADO",
            cicloId: "ciclo-2026-6",
          }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(returnCreated.status, 201);
      const syncCreated = await request(
        "/v1/sincronizacao",
        {
          method: "POST",
          body: JSON.stringify({ operationUuid: "test-operation-1" }),
        },
        "AGENTE_CAMPO",
      );
      assert.equal(syncCreated.status, 201);
    });

  test("tentativas repetidas no mesmo imóvel não aumentam a cobertura do ACE", async () => {
      const managerToken = tokens.get("GESTOR")!;
      const aceToken = tokens.get("AGENTE_CAMPO")!;
      const coveragePath = "/v1/cobertura/aces?cicloId=ciclo-2026-6";
      const beforeResponse = await requestWithToken(coveragePath, managerToken);
      const beforeBody = (await beforeResponse.json()) as {
        data: Array<{ id: string; visitados: number; cobertura: number }>;
      };
      const before = beforeBody.data.find((ace) => ace.id === "u-4");
      assert.ok(before);
  
      for (const operationUuid of [
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      ]) {
        const visit = await requestWithToken("/v1/visitas", aceToken, {
          method: "POST",
          body: JSON.stringify({
            imovelId: "property-100",
            cicloId: "ciclo-2026-6",
            operationUuid,
          }),
        });
        assert.equal(visit.status, 201);
      }
  
      const afterResponse = await requestWithToken(coveragePath, managerToken);
      const afterBody = (await afterResponse.json()) as {
        data: Array<{ id: string; visitados: number; cobertura: number }>;
      };
      const after = afterBody.data.find((ace) => ace.id === "u-4");
      assert.ok(after);
      assert.equal(after.visitados, before.visitados);
      assert.equal(after.cobertura, before.cobertura);
    });
});
