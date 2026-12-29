import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { IdentityUseCases } from "@/api/core/application/use-cases/identity-use-cases";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let buildApp: typeof import("@/api/server/fastify-app").buildApp;
let createMockApiDependencies: typeof import("@/api/hosts/api-dependencies").createMockApiDependencies;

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
  const adminResponse = await request("/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: "admin@recife.vigia.local",
      password: "vigia123",
      role: "ADMIN",
    }),
  });
  assert.equal(adminResponse.status, 200);
  recifeAdminToken = accessTokenFromCookie(adminResponse);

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
  accessTokenFromCookie(laboratoryResponse);
}

let recifeAuthToken = "";
let recifeAdminToken = "";
let recifeAceToken = "";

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
    "@/api/hosts/api-dependencies"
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

describe("VIGIA+ API — tenants e módulos licenciados", () => {
  test("cliente de integração recebe só prefeitura e escopos configurados", async () => {
    const { MockIdentityProvider } = await import(
      "@/api/core/adapters/mock/mock-identity-provider"
    );
    const { createMockDatabase } = await import(
      "@/api/database/mock/create-mock-database"
    );
    const previousClientsConfig = process.env.API_MOCK_INTEGRATION_CLIENTS_JSON;
    process.env.API_MOCK_INTEGRATION_CLIENTS_JSON = JSON.stringify([
      {
        clientId: "parceiro-configurado",
        clientSecret: "segredo-configurado-com-comprimento-seguro-123",
        municipalityId: "lagoa-de-itaenga",
        secretariaIds: ["li-saude"],
        unidadeIds: ["li-vigilancia-urbana"],
        scopes: ["reports:read", "territory:read"],
      },
    ]);
    try {
      const configuredProvider = new MockIdentityProvider(createMockDatabase());
      const configuredSession =
        await configuredProvider.authenticateIntegrationClient({
          clientId: "parceiro-configurado",
          clientSecret: "segredo-configurado-com-comprimento-seguro-123",
        });
      assert.ok(configuredSession);
      assert.deepEqual(configuredSession.principal.scopes, [
        "reports:read",
        "territory:read",
      ]);
    } finally {
      if (previousClientsConfig === undefined) {
        delete process.env.API_MOCK_INTEGRATION_CLIENTS_JSON;
      } else {
        process.env.API_MOCK_INTEGRATION_CLIENTS_JSON = previousClientsConfig;
      }
    }

    const integrationProvider = new MockIdentityProvider(createMockDatabase(), [
      {
        clientId: "parceiro-teste",
        clientSecret: "segredo-de-integracao-para-teste-123456",
        municipalityId: "lagoa-de-itaenga",
        secretariaIds: ["li-saude"],
        unidadeIds: ["li-vigilancia-urbana"],
        scopes: ["territory:read"],
      },
    ]);
    const app = await buildApp({
      ...createMockApiDependencies(),
      identity: new IdentityUseCases(integrationProvider),
    });
    const origin = "http://integration-api.test";
    try {
      const tokenResponse = await injectResponse(
        app,
        `${origin}/v1/auth/token`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            grant_type: "client_credentials",
            client_id: "parceiro-teste",
            client_secret: "segredo-de-integracao-para-teste-123456",
            municipalityId: "recife",
            scopes: ["users:read"],
          }),
        },
      );
      assert.equal(tokenResponse.status, 200);
      const body = (await tokenResponse.json()) as {
        access_token: string;
        expires_in: number;
        scope: string;
        municipality_id: string;
      };
      assert.equal(body.expires_in, 900);
      assert.equal(body.scope, "territory:read");
      assert.equal(body.municipality_id, "lagoa-de-itaenga");
      const tokenClaims = JSON.parse(
        Buffer.from(body.access_token.split(".")[1], "base64url").toString(
          "utf8",
        ),
      ) as {
        municipalityId: string;
        platformId: string;
        scopes: string[];
        clientId: string;
      };
      assert.equal(tokenClaims.municipalityId, "lagoa-de-itaenga");
      assert.ok(tokenClaims.platformId);
      assert.deepEqual(tokenClaims.scopes, ["territory:read"]);
      assert.equal(tokenClaims.clientId, "parceiro-teste");

      const territories = await injectResponse(
        app,
        `${origin}/v1/lagoa-de-itaenga/territorios`,
        {
          headers: { Authorization: `Bearer ${body.access_token}` },
        },
      );
      assert.equal(territories.status, 200);
      const users = await injectResponse(
        app,
        `${origin}/v1/lagoa-de-itaenga/usuarios`,
        {
          headers: { Authorization: `Bearer ${body.access_token}` },
        },
      );
      assert.equal(users.status, 403);
      const otherMunicipality = await injectResponse(
        app,
        `${origin}/v1/recife/territorios`,
        {
          headers: { Authorization: `Bearer ${body.access_token}` },
        },
      );
      assert.equal(otherMunicipality.status, 403);
    } finally {
      await app.close();
    }
  });
  test("exige o identificador da prefeitura na rota e confere com o JWT", async () => {
    const lagoa = tokens.get("GESTOR")!;
    const validPath = await requestWithToken(
      "/v1/usuarios",
      tokens.get("ADMIN")!,
    );
    assert.equal(validPath.status, 200);
    const managerUsers = await requestWithToken("/v1/usuarios", lagoa);
    assert.equal(managerUsers.status, 403);

    const missingMunicipality = await requestWithUnscopedPath(
      "/v1/usuarios",
      lagoa,
    );
    assert.equal(missingMunicipality.status, 403);

    const otherMunicipality = await requestWithUnscopedPath(
      "/v1/recife/usuarios",
      lagoa,
    );
    assert.equal(otherMunicipality.status, 403);
  });
  test("bloqueia mismatch cross-tenant para leitura e qualquer método de escrita", async () => {
    const lagoa = tokens.get("GESTOR")!;
    const crossTenantRequests = [
      ["GET", "/v1/recife/territorios"],
      ["POST", "/v1/recife/atribuicoes"],
      ["PATCH", "/v1/recife/configuracao-municipal"],
      ["PUT", "/v1/recife/configuracao-municipal"],
      ["DELETE", "/v1/recife/visitas/visit-cross-tenant"],
    ] as const;
    for (const [method, path] of crossTenantRequests) {
      const response = await requestWithUnscopedPath(path, lagoa, {
        method,
        ...(method === "POST" || method === "PATCH" || method === "PUT"
          ? { body: JSON.stringify({}) }
          : {}),
      });
      assert.equal(response.status, 403, `${method} ${path}`);
    }
  });
  test("rejeita município divergente em query e body antes de executar mutações", async () => {
    const lagoa = tokens.get("GESTOR")!;
    const queryMismatch = await requestWithToken(
      "/v1/territorios?municipalityId=recife",
      lagoa,
    );
    assert.equal(queryMismatch.status, 403);
    const prefeituraQueryMismatch = await requestWithToken(
      "/v1/territorios?prefeituraId=recife",
      lagoa,
    );
    assert.equal(prefeituraQueryMismatch.status, 403);

    const bodyMismatch = await requestWithToken("/v1/visitas", lagoa, {
      method: "POST",
      body: JSON.stringify({
        imovelId: "property-1",
        cicloId: "ciclo-2026-6",
        municipalityId: "recife",
      }),
    });
    assert.equal(bodyMismatch.status, 403);
    const nestedBodyMismatch = await requestWithUnscopedPath(
      "/v1/auth/switch-role",
      lagoa,
      {
        method: "POST",
        body: JSON.stringify({
          role: "AGENTE_CAMPO",
          metadata: { prefeituraId: "recife" },
        }),
      },
    );
    assert.equal(nestedBodyMismatch.status, 403);

    const matchingQuery = await requestWithToken(
      "/v1/territorios?prefeituraId=lagoa-de-itaenga",
      lagoa,
    );
    assert.equal(matchingQuery.status, 200);
  });
  test("isola registros de imóveis, usuários e amostras entre Lagoa e Recife", async () => {
    const lagoa = tokens.get("GESTOR")!;
    const lagoaProperties = await requestWithToken("/v1/imoveis", lagoa);
    const recifeProperties = await requestWithToken(
      "/v1/imoveis",
      recifeAuthToken,
    );
    const lagoaBody = (await lagoaProperties.json()) as {
      data: Array<{ id: string; municipalityId: string }>;
    };
    const recifeBody = (await recifeProperties.json()) as {
      data: Array<{ id: string; municipalityId: string; block: number }>;
    };
    assert.equal(lagoaBody.data.length, 3000);
    assert.equal(recifeBody.data.length, 3000);
    assert.ok(
      lagoaBody.data.every(
        (property) => property.municipalityId === "lagoa-de-itaenga",
      ),
    );
    assert.ok(
      recifeBody.data.every((property) => property.municipalityId === "recife"),
    );
    assert.equal(recifeBody.data[0].block, 1);
    assert.equal(recifeBody.data.at(-1)?.block, 91);

    const crossProperty = await requestWithToken(
      "/v1/imoveis/property-3001",
      lagoa,
    );
    assert.equal(crossProperty.status, 409);
    assert.equal(
      ((await crossProperty.json()) as { error: { code: string } }).error.code,
      "PERSISTENCE_TENANT_MISMATCH",
    );
    const lagoaUsers = await requestWithToken(
      "/v1/usuarios",
      tokens.get("ADMIN")!,
    );
    const users = (await lagoaUsers.json()) as {
      data: Array<{ municipalityId: string }>;
    };
    assert.ok(
      users.data.every((user) => user.municipalityId === "lagoa-de-itaenga"),
    );
    const samples = await requestWithToken("/v1/amostras", lagoa);
    const sampleRows = (await samples.json()) as {
      data: Array<{ municipalityId: string }>;
    };
    assert.ok(
      sampleRows.data.every(
        (sample) => sample.municipalityId === "lagoa-de-itaenga",
      ),
    );
  });
  test("cobertura e relatório de ciclo rejeitam consultas sem cycleId", async () => {
    for (const path of [
      "/v1/cobertura",
      "/v1/cobertura/aces",
      "/v1/cobertura/territorios",
      "/v1/relatorios/ciclo",
    ]) {
      const response = await request(path);
      assert.equal(response.status, 400, path);
      assert.equal(
        ((await response.json()) as { error: { code: string } }).error.code,
        "CYCLE_ID_REQUIRED",
        path,
      );
    }
    const missingCycle = await request("/v1/cobertura?cicloId=ciclo-2099-1");
    assert.equal(missingCycle.status, 404);
  });

  test("cada GET municipal apresenta apenas dados do tenant autenticado", async () => {
    const endpoints = [
      ["/v1/usuarios", "array"],
      ["/v1/usuarios/aces", "array"],
      ["/v1/estoque/movimentacoes", "array"],
      ["/v1/territorios", "array"],
      ["/v1/quarteiroes", "array"],
      ["/v1/atribuicoes", "array"],
      ["/v1/ciclos", "array"],
      ["/v1/planejamento/ciclos", "array"],
      ["/v1/cobertura/aces?cicloId=ciclo-2026-6", "array"],
      ["/v1/cobertura/territorios?cicloId=ciclo-2026-6", "array"],
      ["/v1/amostras", "array"],
      ["/v1/estoque", "array"],
      ["/v1/saneamento", "array"],
      ["/v1/ocorrencias", "array"],
      ["/v1/retornos", "array"],
      ["/v1/visitas", "array"],
      ["/v1/sincronizacao", "array"],
      ["/v1/fichas-manuais", "array"],
      ["/v1/estoque/consumo", "array"],
      ["/v1/mapas/aces", "array"],
      ["/v1/priorizacao", "array"],
      ["/v1/usuarios/aces", "array"],
    ] as const;
    const objects = [
      "/v1/auth/me",
      "/v1/permissoes",
      "/v1/cobertura?cicloId=ciclo-2026-6",
      "/v1/relatorios/diario",
      "/v1/relatorios/semanal",
      "/v1/relatorios/ciclo?cicloId=ciclo-2026-6",
      "/v1/mapas",
      "/v1/ingestao",
      "/v1/diagnostico",
    ];
    for (const [path, shape] of endpoints) {
      for (const [token, municipalityId] of [
        [tokens.get("GESTOR")!, "lagoa-de-itaenga"],
        [recifeAuthToken, "recife"],
      ]) {
        const readToken =
          path === "/v1/usuarios"
            ? municipalityId === "recife"
              ? recifeAdminToken
              : tokens.get("ADMIN")!
            : token;
        const response = await requestWithToken(path, readToken);
        assert.equal(response.status, 200, `${path} ${municipalityId}`);
        const body = (await response.json()) as {
          data: unknown[] | Record<string, unknown>;
        };
        if (shape === "array") {
          const rows = body.data as Array<Record<string, unknown>>;
          assert.ok(
            rows.every((row) => row.municipalityId === municipalityId),
            `${path} deve retornar somente ${municipalityId}`,
          );
        } else {
          assert.equal(
            (body.data as Record<string, unknown>).municipalityId,
            municipalityId,
            path,
          );
        }
      }
    }
    for (const [token, municipalityId] of [
      [tokens.get("GESTOR")!, "lagoa-de-itaenga"],
      [recifeAuthToken, "recife"],
    ]) {
      for (const path of objects) {
        const response = await requestWithToken(path, token);
        assert.equal(response.status, 200, `${path} ${municipalityId}`);
        const body = (await response.json()) as {
          data: Record<string, unknown>;
        };
        assert.equal(
          body.data.municipalityId,
          municipalityId,
          `${path} deve retornar somente ${municipalityId}`,
        );
      }

      const municipalityAceId =
        municipalityId === "recife" ? "recife-u-4" : "u-4";
      const propertyId =
        municipalityId === "recife" ? "property-3001" : "property-1";
      const sampleId =
        municipalityId === "recife" ? "recife-amostra-001" : "amostra-001";
      const agentToken =
        municipalityId === "recife"
          ? recifeAceToken
          : tokens.get("AGENTE_CAMPO")!;
      const user = await requestWithToken(
        `/v1/usuarios/${municipalityAceId}`,
        token,
      );
      const meHistory = await requestWithToken("/v1/me/historico", token);
      const property = await requestWithToken(
        `/v1/imoveis/${propertyId}`,
        token,
      );
      const sample = await requestWithToken(`/v1/amostras/${sampleId}`, token);
      const propertyVisits = await requestWithToken(
        `/v1/imoveis/${propertyId}/visitas`,
        token,
      );
      const propertyReturns = await requestWithToken(
        `/v1/imoveis/${propertyId}/retornos`,
        token,
      );
      const aceHistory = await requestWithToken(
        `/v1/usuarios/aces/${municipalityAceId}/historico`,
        token,
      );
      const aceProperties = await requestWithToken(
        `/v1/usuarios/aces/${municipalityAceId}/imoveis`,
        token,
      );
      const visitList = await requestWithToken("/v1/visitas", token);
      const visitRows = (await visitList.json()) as {
        data: Array<{ id: string }>;
      };
      const visitId = visitRows.data[0]?.id;
      assert.ok(visitId, `${municipalityId} precisa ter uma visita mockada`);
      const visit = await requestWithToken(`/v1/visitas/${visitId}`, token);
      const visitOccurrences = await requestWithToken(
        `/v1/visitas/${visitId}/ocorrencias`,
        token,
      );
      const visitAttachments = await requestWithToken(
        `/v1/visitas/${visitId}/anexos`,
        token,
      );
      const syncId = `sync-test-${municipalityId}`;
      const syncWrite = await requestWithToken(
        "/v1/sincronizacao",
        agentToken,
        {
          method: "POST",
          body: JSON.stringify({ operationUuid: syncId }),
        },
      );
      assert.equal(syncWrite.status, 201);
      const syncRecord = await requestWithToken(
        `/v1/sincronizacao/${syncId}`,
        token,
      );
      for (const [path, response] of [
        [`/v1/usuarios/${municipalityAceId}`, user],
        ["/v1/me/historico", meHistory],
        [`/v1/imoveis/${propertyId}`, property],
        [`/v1/amostras/${sampleId}`, sample],
        [`/v1/visitas/${visitId}`, visit],
        [`/v1/usuarios/aces/${municipalityAceId}/historico`, aceHistory],
        [`/v1/sincronizacao/${syncId}`, syncRecord],
      ] as const) {
        assert.equal(response.status, 200, `${path} ${municipalityId}`);
        const body = (await response.json()) as {
          data: Record<string, unknown>;
        };
        assert.equal(
          body.data.municipalityId,
          municipalityId,
          `${path} deve retornar somente ${municipalityId}`,
        );
      }
      for (const [path, response] of [
        [`/v1/imoveis/${propertyId}/visitas`, propertyVisits],
        [`/v1/imoveis/${propertyId}/retornos`, propertyReturns],
        [`/v1/visitas/${visitId}/ocorrencias`, visitOccurrences],
        [`/v1/visitas/${visitId}/anexos`, visitAttachments],
      ] as const) {
        assert.equal(response.status, 200, `${path} ${municipalityId}`);
        const body = (await response.json()) as {
          data: Array<Record<string, unknown>>;
        };
        assert.ok(
          body.data.every((row) => row.municipalityId === municipalityId),
          `${path} deve retornar somente ${municipalityId}`,
        );
      }
      assert.equal(aceProperties.status, 200);
      const acePropertyBody = (await aceProperties.json()) as {
        data: Array<Record<string, unknown>>;
      };
      assert.ok(
        acePropertyBody.data.every(
          (row) => row.municipalityId === municipalityId,
        ),
      );

      const planningCycleId =
        municipalityId === "recife" ? "recife-ciclo-2026-6" : "ciclo-2026-6";
      const planningActions = await requestWithToken(
        `/v1/planejamento/ciclos/${planningCycleId}/acoes`,
        token,
      );
      assert.equal(planningActions.status, 200);
      const planningBody = (await planningActions.json()) as {
        municipalityId: string;
      };
      assert.equal(planningBody.municipalityId, municipalityId);
    }
  });
  test("ADMIN salva expediente no próprio município e ACE não pode alterá-lo", async () => {
    const lagoaToken = tokens.get("ADMIN")!;
    const lagoaBeforeResponse = await requestWithToken(
      "/v1/configuracao-municipal",
      lagoaToken,
    );
    const recifeBeforeResponse = await requestWithToken(
      "/v1/configuracao-municipal",
      recifeAdminToken,
    );
    assert.equal(lagoaBeforeResponse.status, 200);
    assert.equal(recifeBeforeResponse.status, 200);
    const lagoaBeforeBody = (await lagoaBeforeResponse.json()) as {
      data: { residentPrivacy: Record<string, unknown> };
    };
    const recifeBeforeBody = (await recifeBeforeResponse.json()) as {
      data: { residentPrivacy: Record<string, unknown> };
    };
    const original = lagoaBeforeBody.data.residentPrivacy;
    const recifeOriginal = recifeBeforeBody.data.residentPrivacy;
    const demonstrationSchedule = {
      ...original,
      horarioInicio: "00:00",
      horarioFim: "23:59",
      diasPermitidos: ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"],
      vigenciaAtiva: true,
    };

    let saved = false;
    try {
      const saveResponse = await requestWithToken(
        "/v1/configuracao-municipal",
        lagoaToken,
        { method: "PUT", body: JSON.stringify(demonstrationSchedule) },
      );
      assert.equal(saveResponse.status, 200);
      saved = true;
      const saveBody = (await saveResponse.json()) as {
        data: Record<string, unknown>;
      };
      assert.deepEqual(saveBody.data, demonstrationSchedule);

      const rereadResponse = await requestWithToken(
        "/v1/configuracao-municipal",
        lagoaToken,
      );
      const rereadBody = (await rereadResponse.json()) as {
        data: { residentPrivacy: Record<string, unknown> };
      };
      assert.equal(rereadResponse.status, 200);
      assert.deepEqual(rereadBody.data.residentPrivacy, demonstrationSchedule);

      const recifeAfterResponse = await requestWithToken(
        "/v1/configuracao-municipal",
        recifeAdminToken,
      );
      const recifeAfterBody = (await recifeAfterResponse.json()) as {
        data: { residentPrivacy: Record<string, unknown> };
      };
      assert.deepEqual(recifeAfterBody.data.residentPrivacy, recifeOriginal);

      const forbiddenResponse = await requestWithToken(
        "/v1/configuracao-municipal",
        tokens.get("AGENTE_CAMPO")!,
        { method: "PUT", body: JSON.stringify(demonstrationSchedule) },
      );
      assert.equal(forbiddenResponse.status, 403);
      const managerForbiddenResponse = await requestWithToken(
        "/v1/configuracao-municipal",
        tokens.get("GESTOR")!,
        { method: "PUT", body: JSON.stringify(demonstrationSchedule) },
      );
      assert.equal(managerForbiddenResponse.status, 403);
      const managerReadForbiddenResponse = await requestWithToken(
        "/v1/configuracao-municipal",
        tokens.get("GESTOR")!,
      );
      assert.equal(managerReadForbiddenResponse.status, 403);
    } finally {
      if (saved) {
        const restoreResponse = await requestWithToken(
          "/v1/configuracao-municipal",
          lagoaToken,
          { method: "PUT", body: JSON.stringify(original) },
        );
        assert.equal(restoreResponse.status, 200);
      }
    }
  });
  test("as referências entre mocks pertencem à mesma prefeitura", async () => {
    for (const [token, municipalityId] of [
      [tokens.get("GESTOR")!, "lagoa-de-itaenga"],
      [recifeAuthToken, "recife"],
    ]) {
      const [
        usersResponse,
        cyclesResponse,
        assignmentsResponse,
        propertiesResponse,
        samplesResponse,
        visitsResponse,
        returnsResponse,
        territoriesResponse,
        sanitationResponse,
      ] = await Promise.all([
        requestWithToken(
          "/v1/usuarios",
          municipalityId === "recife" ? recifeAdminToken : tokens.get("ADMIN")!,
        ),
        requestWithToken("/v1/ciclos", token),
        requestWithToken("/v1/atribuicoes", token),
        requestWithToken("/v1/imoveis", token),
        requestWithToken("/v1/amostras", token),
        requestWithToken("/v1/visitas", token),
        requestWithToken("/v1/retornos", token),
        requestWithToken("/v1/territorios", token),
        requestWithToken("/v1/saneamento", token),
      ]);
      const [
        users,
        cycles,
        assignments,
        properties,
        samples,
        visits,
        returns,
        territories,
        sanitation,
      ] = (await Promise.all([
        usersResponse.json(),
        cyclesResponse.json(),
        assignmentsResponse.json(),
        propertiesResponse.json(),
        samplesResponse.json(),
        visitsResponse.json(),
        returnsResponse.json(),
        territoriesResponse.json(),
        sanitationResponse.json(),
      ])) as Array<{ data: Array<Record<string, unknown>> }>;
      const userIds = new Set(users.data.map((item) => item.id));
      const cycleIds = new Set(cycles.data.map((item) => item.id));
      const propertyIds = new Set(properties.data.map((item) => item.id));
      const territoryNames = new Set(territories.data.map((item) => item.nome));

      for (const [collectionName, rows] of [
        ["usuários", users.data],
        ["ciclos", cycles.data],
        ["atribuições", assignments.data],
        ["imóveis", properties.data],
        ["amostras", samples.data],
        ["visitas", visits.data],
        ["retornos", returns.data],
        ["territórios", territories.data],
        ["saneamento", sanitation.data],
      ] as const) {
        assert.ok(
          rows.every((row) => row.municipalityId === municipalityId),
          `${collectionName} deve pertencer a ${municipalityId}`,
        );
      }
      assert.ok(
        assignments.data.every(
          (row) =>
            cycleIds.has(row.cicloId) &&
            (row.aceId === null || userIds.has(row.aceId)),
        ),
        `atribuições devem apontar para ACEs e ciclos de ${municipalityId}`,
      );
      assert.ok(
        properties.data.every(
          (row) => row.assignedAceId === null || userIds.has(row.assignedAceId),
        ),
        `imóveis devem apontar para ACEs de ${municipalityId}`,
      );
      assert.ok(
        samples.data.every((row) =>
          propertyIds.has(
            String((row.property as { id?: string } | undefined)?.id ?? ""),
          ),
        ),
        `amostras devem apontar para imóveis de ${municipalityId}`,
      );
      assert.ok(
        visits.data.every(
          (row) =>
            propertyIds.has(row.imovelId) &&
            userIds.has(row.aceId) &&
            cycleIds.has(row.cicloId),
        ),
        `visitas devem apontar para imóveis, ACEs e ciclos de ${municipalityId}`,
      );
      assert.ok(
        returns.data.every(
          (row) =>
            propertyIds.has(row.imovelId) &&
            userIds.has(row.aceId) &&
            cycleIds.has(row.cicloId),
        ),
        `retornos devem apontar para imóveis, ACEs e ciclos de ${municipalityId}`,
      );
      assert.ok(
        sanitation.data.every((row) => territoryNames.has(row.bairro)),
        `ocorrências de saneamento devem referenciar territórios de ${municipalityId}`,
      );
    }
  });
  test("recusa prefeitura sem cadastro e vínculo explícito com uma plataforma", async () => {
    const { JwtTokenService } = await import(
      "@/api/core/adapters/mock/jwt-token-service"
    );
    const foreignToken = new JwtTokenService().signToken({
      id: "gestor-outra-prefeitura",
      email: "gestor@outra-prefeitura.local",
      role: "GESTOR",
      municipalityId: "outra-prefeitura",
      platformId: "plataforma-outra-prefeitura",
      secretariaIds: [],
      unidadeIds: [],
    });
    const protectedPaths = [
      "/v1/imoveis",
      "/v1/visitas",
      "/v1/usuarios",
      "/v1/usuarios/aces",
      "/v1/quarteiroes",
      "/v1/territorios",
      "/v1/atribuicoes",
      "/v1/ciclos",
      "/v1/cobertura/aces",
      "/v1/cobertura/territorios",
      "/v1/amostras",
      "/v1/estoque",
      "/v1/estoque/movimentacoes",
      "/v1/estoque/consumo",
      "/v1/ocorrencias",
      "/v1/saneamento",
      "/v1/retornos",
      "/v1/sincronizacao",
      "/v1/fichas-manuais",
      "/v1/mapas/aces",
      "/v1/priorizacao",
      "/v1/auth/me",
      "/v1/permissoes",
      "/v1/configuracao-municipal",
      "/v1/cobertura",
      "/v1/relatorios/diario",
      "/v1/relatorios/semanal",
      "/v1/relatorios/ciclo?cicloId=ciclo-2026-6",
      "/v1/mapas",
      "/v1/ingestao",
    ];
    for (const path of protectedPaths) {
      const response = await request(path, {
        headers: { Authorization: `Bearer ${foreignToken}` },
      });
      assert.equal(response.status, 404, path);
    }
    const response = await request("/v1/atribuicoes", {
      method: "POST",
      body: JSON.stringify({
        quarteiraoId: "quarteirao-1",
        aceId: "u-4",
        cicloId: "ciclo-2026-6",
      }),
      headers: { Authorization: `Bearer ${foreignToken}` },
    });
    assert.equal(response.status, 404);
  });
  test("restringe o gestor às secretarias e unidades do token", async () => {
    const { JwtTokenService } = await import(
      "@/api/core/adapters/mock/jwt-token-service"
    );
    const tokenService = new JwtTokenService();
    const ruralManagerToken = tokenService.signToken({
      id: "gestor-unidade-rural",
      email: "gestor-rural@vigia.local",
      role: "GESTOR",
      municipalityId: "lagoa-de-itaenga",
      platformId: "plataforma-vigia",
      secretariaIds: ["li-saude"],
      unidadeIds: ["li-vigilancia-rural"],
    });

    const propertiesResponse = await requestWithToken(
      "/v1/imoveis",
      ruralManagerToken,
    );
    assert.equal(propertiesResponse.status, 200);
    const propertiesBody = (await propertiesResponse.json()) as {
      data: Array<{ id: string; unidadeId: string; secretariaId: string }>;
    };
    assert.ok(propertiesBody.data.length > 0);
    assert.ok(
      propertiesBody.data.every(
        (property) =>
          property.unidadeId === "li-vigilancia-rural" &&
          property.secretariaId === "li-saude",
      ),
    );

    for (const [path, identity] of [
      ["/v1/territorios", "unidadeId"],
      ["/v1/quarteiroes", "unidadeId"],
      ["/v1/visitas", "municipalityId"],
      ["/v1/usuarios/aces", "id"],
      ["/v1/mapas/aces", "aceId"],
    ] as const) {
      const response = await requestWithToken(path, ruralManagerToken);
      assert.equal(response.status, 200, path);
      const body = (await response.json()) as {
        data: Array<Record<string, unknown>>;
      };
      if (identity === "unidadeId") {
        assert.ok(
          body.data.every((item) => item.unidadeId === "li-vigilancia-rural"),
          `${path} não pode retornar unidades fora do escopo`,
        );
      }
      if (identity === "id" || identity === "aceId") {
        assert.ok(
          body.data.every((item) =>
            ["u-8", "u-10"].includes(String(item[identity])),
          ),
          `${path} não pode listar ACEs de outra unidade`,
        );
      }
      if (path === "/v1/visitas") {
        const propertyIds = new Set(
          propertiesBody.data.map((property) => property.id),
        );
        assert.ok(
          body.data.every((visit) => propertyIds.has(String(visit.imovelId))),
          "visitas devem corresponder a imóveis da unidade autorizada",
        );
      }
    }

    const samplesInRuralUnit = await requestWithToken(
      "/v1/amostras",
      ruralManagerToken,
    );
    assert.deepEqual(
      ((await samplesInRuralUnit.json()) as { data: unknown[] }).data,
      [],
      "amostras ligadas a imóveis urbanos não podem vazar para a unidade rural",
    );
    const assignmentsInRuralUnit = await requestWithToken(
      "/v1/atribuicoes",
      ruralManagerToken,
    );
    const assignmentRows = (await assignmentsInRuralUnit.json()) as {
      data: Array<{ quarteiraoId: string }>;
    };
    assert.ok(
      assignmentRows.data.every(
        (assignment) =>
          Number(assignment.quarteiraoId.match(/(\d+)$/)?.[1]) > 30,
      ),
      "atribuições devem ficar dentro da unidade do gestor",
    );

    for (const path of [
      "/v1/visitas/visita-seed-1",
      "/v1/visitas/visita-seed-1/ocorrencias",
      "/v1/visitas/visita-seed-1/anexos",
      "/v1/imoveis/property-1/visitas",
      "/v1/relatorios/diario?aceId=u-4",
    ]) {
      const response = await requestWithToken(path, ruralManagerToken);
      assert.equal(response.status, 404, `${path} não pode cruzar unidade`);
    }

    const urbanProperty = await requestWithToken(
      "/v1/imoveis/property-1",
      ruralManagerToken,
    );
    assert.equal(urbanProperty.status, 404);
    const urbanAceHistory = await requestWithToken(
      "/v1/usuarios/aces/u-4/historico",
      ruralManagerToken,
    );
    assert.equal(urbanAceHistory.status, 404);
    const ruralAceHistory = await requestWithToken(
      "/v1/usuarios/aces/u-8/historico",
      ruralManagerToken,
    );
    assert.equal(ruralAceHistory.status, 200);

    const crossUnitAssignment = await requestWithToken(
      "/v1/atribuicoes",
      ruralManagerToken,
      {
        method: "POST",
        body: JSON.stringify({
          quarteiraoId: "quarteirao-1",
          aceId: "u-8",
          cicloId: "ciclo-2026-6",
        }),
      },
    );
    assert.equal(crossUnitAssignment.status, 404);

    const worksSecretariatToken = tokenService.signToken({
      id: "gestor-obras",
      email: "gestor-obras@vigia.local",
      role: "GESTOR",
      municipalityId: "lagoa-de-itaenga",
      platformId: "plataforma-vigia",
      secretariaIds: ["li-obras"],
      unidadeIds: ["li-cadastro-imobiliario"],
    });
    const worksProperties = await requestWithToken(
      "/v1/imoveis",
      worksSecretariatToken,
    );
    assert.equal(worksProperties.status, 200);
    assert.deepEqual(
      ((await worksProperties.json()) as { data: unknown[] }).data,
      [],
    );
    const worksInventory = await requestWithToken(
      "/v1/estoque",
      worksSecretariatToken,
    );
    assert.deepEqual(
      ((await worksInventory.json()) as { data: unknown[] }).data,
      [],
    );
    const worksAceHistory = await requestWithToken(
      "/v1/usuarios/aces/u-4/historico",
      worksSecretariatToken,
    );
    assert.equal(worksAceHistory.status, 404);
  });
  test("GETs principais retornam contrato com data", async () => {
    const paths = [
      "/v1/auth/me",
      "/v1/usuarios",
      "/v1/territorios",
      "/v1/quarteiroes",
      "/v1/atribuicoes",
      "/v1/imoveis?page=1&limit=10",
      "/v1/visitas",
      "/v1/cobertura?cicloId=ciclo-2026-6",
      "/v1/cobertura/aces?cicloId=ciclo-2026-6",
      "/v1/cobertura/territorios?cicloId=ciclo-2026-6",
      "/v1/amostras",
      "/v1/estoque",
      "/v1/estoque/movimentacoes",
      "/v1/estoque/consumo",
      "/v1/relatorios/diario",
      "/v1/relatorios/semanal",
      "/v1/relatorios/ciclo?cicloId=ciclo-2026-6",
      "/v1/planejamento/ciclos",
      "/v1/mapas",
      "/v1/mapas/aces",
      "/v1/hotspots",
      "/v1/saneamento",
      "/v1/ocorrencias",
      "/v1/sincronizacao",
      "/v1/fichas-manuais",
      "/v1/priorizacao",
      "/v1/diagnostico",
      "/v1/ingestao",
    ];
    for (const path of paths) {
      const token = path === "/v1/usuarios" ? tokens.get("ADMIN")! : undefined;
      const response = token
        ? await requestWithToken(path, token)
        : await request(path);
      assert.equal(response.status, 200, path);
      const body = (await response.json()) as { data: unknown };
      assert.ok("data" in body, path);
    }
  });

  test("alterar política invalida cache só do tenant e XFF não cruza escopos", async () => {
    const coveragePath =
      "/v1/cobertura?cicloId=ciclo-2026-6&cacheProbe=tenant-cache-security";
    const tenantACache = await requestWithToken(
      coveragePath,
      tokens.get("GESTOR")!,
    );
    assert.equal(tenantACache.headers.get("x-cache"), "MISS");
    assert.equal(
      (await requestWithToken(coveragePath, tokens.get("GESTOR")!)).headers.get(
        "x-cache",
      ),
      "HIT",
    );

    const tenantBCache = await requestWithToken(coveragePath, recifeAuthToken);
    assert.equal(tenantBCache.headers.get("x-cache"), "MISS");
    assert.equal(
      (await requestWithToken(coveragePath, recifeAuthToken)).headers.get(
        "x-cache",
      ),
      "HIT",
    );

    const configResponse = await requestWithToken(
      "/v1/configuracao-municipal",
      tokens.get("ADMIN")!,
    );
    assert.equal(configResponse.status, 200);
    const configBody = (await configResponse.json()) as {
      data: { residentPrivacy: Record<string, unknown> };
    };
    const originalPolicy = configBody.data.residentPrivacy;
    try {
      const update = await requestWithToken(
        "/v1/configuracao-municipal",
        tokens.get("ADMIN")!,
        {
          method: "PUT",
          body: JSON.stringify({
            ...originalPolicy,
            exibirDadosMoradorParaAce:
              originalPolicy.exibirDadosMoradorParaAce !== true,
          }),
        },
      );
      assert.equal(update.status, 200);
      assert.equal(
        (
          await requestWithToken(coveragePath, tokens.get("GESTOR")!)
        ).headers.get("x-cache"),
        "MISS",
        "mutação de política remove a leitura cacheada do tenant A",
      );
      assert.equal(
        (await requestWithToken(coveragePath, recifeAuthToken)).headers.get(
          "x-cache",
        ),
        "HIT",
        "a política do tenant A não invalida a leitura cacheada do tenant B",
      );
    } finally {
      await requestWithToken(
        "/v1/configuracao-municipal",
        tokens.get("ADMIN")!,
        {
          method: "PUT",
          body: JSON.stringify(originalPolicy),
        },
      );
    }

    const forgedCrossTenant = await requestWithUnscopedPath(
      "/v1/recife/cobertura?cicloId=ciclo-2026-6",
      tokens.get("GESTOR")!,
      { headers: { "x-forwarded-for": "203.0.113.80" } },
    );
    assert.equal(forgedCrossTenant.status, 403);
  });
});
