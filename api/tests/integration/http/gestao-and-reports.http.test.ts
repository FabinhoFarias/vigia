import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";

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
  accessTokenFromCookie(aceResponse);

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

describe("VIGIA+ API — segurança e contratos", () => {
  test("relatórios e hotspots variam pelos ciclos encerrados em ambas as prefeituras", async () => {
    const municipalities = [
      {
        token: tokens.get("GESTOR")!,
        prefix: "",
        ids: ["ciclo-2026-3", "ciclo-2026-4", "ciclo-2026-5", "ciclo-2026-6"],
      },
      {
        token: recifeAuthToken,
        prefix: "recife-",
        ids: [
          "recife-ciclo-2026-3",
          "recife-ciclo-2026-4",
          "recife-ciclo-2026-5",
          "recife-ciclo-2026-6",
        ],
      },
    ];
    for (const municipality of municipalities) {
      const signatures = new Set<string>();
      for (const cicloId of municipality.ids) {
        const response = await requestWithToken(
          `/v1/relatorios/ciclo?cicloId=${cicloId}`,
          municipality.token,
        );
        assert.equal(response.status, 200, await response.clone().text());
        const { data } = (await response.json()) as {
          data: {
            visitas: number;
            concluidas: number;
            fechados: number;
            recusas: number;
            desocupados: number;
            totals: {
              inspectedDeposits: number;
              samples: number;
              treated: number;
              focosPositivos: number;
              iip: number;
            };
            cobertura: number;
          };
        };
        assert.ok(data.visitas > 0);
        assert.equal(
          data.concluidas + data.fechados + data.recusas + data.desocupados,
          data.visitas,
        );
        assert.ok(data.totals.inspectedDeposits > 0);
        assert.ok(data.totals.samples > 0);
        assert.ok(data.totals.treated > 0);
        assert.ok(data.totals.iip >= 0);
        if (cicloId.endsWith("-3"))
          assert.ok(
            data.totals.iip >= 3.5 && data.totals.iip <= 4.8,
            `IIP alto esperado: ${data.totals.iip}`,
          );
        if (cicloId.endsWith("-4"))
          assert.ok(
            data.totals.iip >= 1.8 && data.totals.iip <= 2.9,
            `IIP intermediário esperado: ${data.totals.iip}`,
          );
        if (cicloId.endsWith("-5"))
          assert.ok(
            data.totals.iip < 1.5,
            `IIP controlado esperado: ${data.totals.iip}`,
          );
        signatures.add(
          JSON.stringify([
            data.visitas,
            data.totals.inspectedDeposits,
            data.totals.samples,
            data.totals.focosPositivos,
          ]),
        );
      }
      assert.equal(
        signatures.size,
        municipality.ids.length,
        "cada ciclo deve ter assinatura própria",
      );
      const hotspots = await requestWithToken(
        `/v1/hotspots?cicloId=${municipality.ids[0]}`,
        municipality.token,
      );
      assert.equal(hotspots.status, 200);
      const hotspotBody = (await hotspots.json()) as {
        data: { events: Array<{ timestamp: string }> };
      };
      assert.ok(hotspotBody.data.events.length > 0);
      assert.ok(
        hotspotBody.data.events.every(
          (event) =>
            event.timestamp >= "2026-05-01" &&
            event.timestamp <= "2026-06-30T23:59:59",
        ),
      );
    }
  });

  test("fluxos mockados de planejamento, laboratório, estoque, saneamento e papel", async () => {
    const cycleResponse = await request("/v1/planejamento/ciclos", {
      method: "POST",
      body: JSON.stringify({
        nome: "Ciclo de demonstração da API",
        inicio: "2027-01-01",
        fim: "2027-02-28",
        modalidades: ["LI", "T"],
      }),
    });
    assert.equal(cycleResponse.status, 201);
    const cycleBody = (await cycleResponse.json()) as {
      data: { id: string };
    };
    const duplicateCycle = await request("/v1/planejamento/ciclos", {
      method: "POST",
      body: JSON.stringify({
        nome: "Ciclo duplicado",
        inicio: "2027-01-01",
        fim: "2027-02-28",
        modalidades: ["LI"],
      }),
    });
    assert.equal(duplicateCycle.status, 409);
    assert.equal(
      ((await duplicateCycle.json()) as { error: { code: string } }).error.code,
      "PERSISTENCE_UNIQUE_CONFLICT",
    );
    const actionResponse = await request(
      `/v1/planejamento/ciclos/${cycleBody.data.id}/acoes`,
      {
        method: "POST",
        body: JSON.stringify({
          titulo: "Revisitar setor prioritário",
          tipo: "RETORNO",
          territorioId: "centro",
          aceId: "u-4",
        }),
      },
    );
    assert.equal(
      actionResponse.status,
      201,
      await actionResponse.clone().text(),
    );
    const cycleUpdate = await request(
      `/v1/planejamento/ciclos/${cycleBody.data.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({ nome: "Ciclo de demonstração revisado" }),
      },
    );
    assert.equal(cycleUpdate.status, 200);
    assert.equal(
      ((await cycleUpdate.json()) as { data: { nome: string } }).data.nome,
      "Ciclo de demonstração revisado",
    );
    const publishedCycle = await request(
      `/v1/planejamento/ciclos/${cycleBody.data.id}/publicar`,
      { method: "POST", body: "{}" },
    );
    assert.equal(publishedCycle.status, 200);
    assert.equal(
      ((await publishedCycle.json()) as { data: { status: string } }).data
        .status,
      "ATIVO",
    );
    const actionsResponse = await request(
      `/v1/planejamento/ciclos/${cycleBody.data.id}/acoes`,
    );
    assert.equal(
      ((await actionsResponse.json()) as { data: unknown[] }).data.length,
      1,
    );

    const laboratoryToken = tokens.get("LABORATORISTA");
    assert.ok(laboratoryToken);
    const receipt = await requestWithToken(
      "/v1/amostras/amostra-002/recebimento",
      laboratoryToken,
      { method: "POST", body: JSON.stringify({ observacao: "Recebida" }) },
    );
    assert.equal(receipt.status, 200);
    const analysis = await requestWithToken(
      "/v1/amostras/amostra-002/analise",
      laboratoryToken,
      {
        method: "POST",
        body: JSON.stringify({ observacao: "Triagem iniciada" }),
      },
    );
    assert.equal(analysis.status, 200);
    const sampleResult = await requestWithToken(
      "/v1/amostras/amostra-002/resultado",
      laboratoryToken,
      { method: "POST", body: JSON.stringify({ resultado: "NEGATIVO" }) },
    );
    assert.equal(sampleResult.status, 201);

    const stockMovement = await request("/v1/estoque/movimentacoes", {
      method: "POST",
      body: JSON.stringify({
        produtoId: "bti-granulado",
        tipo: "ENTRADA",
        quantidade: 5,
        observacao: "Conferência física de teste",
      }),
    });
    assert.equal(stockMovement.status, 201);
    const movementList = await request("/v1/estoque/movimentacoes");
    assert.ok(
      ((await movementList.json()) as { data: unknown[] }).data.length > 0,
    );

    const sanitation = await request("/v1/saneamento", {
      method: "POST",
      body: JSON.stringify({
        tipo: "Água parada em recipiente",
        endereco: "Rua de teste, 10",
        territorioId: "centro",
        responsavel: "Vigilância Ambiental",
        prazo: "2026-12-20",
      }),
    });
    assert.equal(sanitation.status, 201);
    const sanitationBody = (await sanitation.json()) as {
      data: { id: string };
    };
    const sanitationUpdate = await request(
      `/v1/saneamento/${sanitationBody.data.id}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ status: "EM_TRATATIVA" }),
      },
    );
    assert.equal(sanitationUpdate.status, 200);

    const paperForm = await request(
      "/v1/fichas-manuais",
      {
        method: "POST",
        body: JSON.stringify({
          imovelId: "property-1",
          cicloId: "ciclo-2026-6",
          aceId: "u-4",
          dataAtividade: "2026-11-20",
          acesso: "REALIZADO",
        }),
      },
      "DIGITADOR",
    );
    assert.equal(paperForm.status, 201);
    const paperList = await request("/v1/fichas-manuais", {}, "DIGITADOR");
    const paperData = (await paperList.json()) as {
      data: Array<{ origemRegistro?: string }>;
    };
    assert.ok(paperData.data.some((item) => item.origemRegistro === "PAPEL"));
  });

  test("relatórios calculam dados por período e identificam a geração", async () => {
    const dailyResponse = await request(
      "/v1/relatorios/diario?data=2026-11-17&cicloId=ciclo-2026-6&aceId=u-4",
    );
    assert.equal(dailyResponse.status, 200);
    const daily = (await dailyResponse.json()) as {
      data: {
        visitas: number;
        rows: unknown[][];
        totals: { properties: number; inspectedDeposits: number };
        fieldSummary: { depositsInspected: number[]; pending: number[] };
        generatedAt: string;
        generationId: string;
        templateVersion: string;
        parameters: { aceId: string; data: string };
      };
    };
    assert.ok(daily.data.visitas > 0);
    assert.equal(daily.data.rows.length, daily.data.visitas);
    assert.equal(daily.data.totals.properties, daily.data.visitas);
    assert.ok(daily.data.fieldSummary.depositsInspected.length > 0);
    assert.equal(daily.data.parameters.aceId, "u-4");
    assert.equal(daily.data.parameters.data, "2026-11-17");
    assert.ok(daily.data.generatedAt);
    assert.ok(daily.data.generationId);
    assert.equal(daily.data.templateVersion, "resumo-diario-v1");

    const weeklyResponse = await request(
      "/v1/relatorios/semanal?semana=2026-W47&cicloId=ciclo-2026-6&aceId=u-4",
    );
    assert.equal(weeklyResponse.status, 200);
    const weekly = (await weeklyResponse.json()) as {
      data: {
        dataInicio: string;
        dataFim: string;
        visitas: number;
        dias: Array<{ data: string; visitas: number }>;
        parameters: { aceId: string };
        totals: { inspectedDeposits: number; samples: number; treated: number };
      };
    };
    assert.equal(weekly.data.dataInicio, "2026-11-16");
    assert.equal(weekly.data.dataFim, "2026-11-22");
    assert.ok(weekly.data.visitas > 0);
    assert.ok(weekly.data.totals.inspectedDeposits >= 0);
    assert.ok(weekly.data.totals.samples >= 0);
    assert.ok(
      weekly.data.dias.every(
        (day) => day.data >= "2026-11-16" && day.data <= "2026-11-22",
      ),
    );
    assert.equal(weekly.data.parameters.aceId, "u-4");

    const cycleResponse = await request(
      "/v1/relatorios/ciclo?cicloId=ciclo-2026-6&aceId=u-4",
    );
    assert.equal(cycleResponse.status, 200);
    const cycle = (await cycleResponse.json()) as {
      data: { visitas: number; aceId: string; templateVersion: string };
    };
    assert.ok(cycle.data.visitas > 0);
    assert.equal(cycle.data.aceId, "u-4");
    assert.equal(cycle.data.templateVersion, "resumo-ciclo-v1");

    const periodResponse = await request(
      "/v1/relatorios/periodo?periodo=CICLO&referencia=6%2F2026&aceId=u-4",
    );
    assert.equal(periodResponse.status, 200);
    const period = (await periodResponse.json()) as {
      data: { cicloId: string; aceId: string; templateVersion: string };
    };
    assert.equal(period.data.cicloId, "ciclo-2026-6");
    assert.equal(period.data.aceId, "u-4");
    assert.equal(period.data.templateVersion, "resumo-ciclo-v1");

    const invalidPeriod = await request(
      "/v1/relatorios/semanal?semana=semana-qualquer",
    );
    assert.equal(invalidPeriod.status, 400);
    const invalidDate = await request("/v1/relatorios/diario?data=2026-99-99");
    assert.equal(invalidDate.status, 400);
  });

  test("totais de visitas do painel respeitam ciclo, janela temporal e somam por ACE", async () => {
    const cycles = [
      ["ciclo-2026-1", "2026-01-01", "2026-02-28"],
      ["ciclo-2026-2", "2026-03-01", "2026-04-30"],
      ["ciclo-2026-3", "2026-05-01", "2026-06-30"],
      ["ciclo-2026-5", "2026-09-01", "2026-10-31"],
    ];
    for (const [cycleId, start, end] of cycles) {
      const visitsResponse = await request(`/v1/visitas?cicloId=${cycleId}`);
      assert.equal(visitsResponse.status, 200);
      const visits = (await visitsResponse.json()) as {
        data: Array<Record<string, unknown>>;
      };
      assert.ok(
        visits.data.every((visit) => {
          const date = String(visit.visitadoEm ?? visit.dataAtividade ?? "");
          return date >= start && date <= end;
        }),
        `visitas devem estar dentro da janela de ${cycleId}`,
      );
      const realizedTotal = visits.data.filter(
        (visit) => visit.acesso === "REALIZADO" && Boolean(visit.aceId),
      ).length;
      const [coverageResponse, aceResponse, territoryResponse] =
        await Promise.all([
          request(`/v1/cobertura?cicloId=${cycleId}`),
          request(`/v1/cobertura/aces?cicloId=${cycleId}`),
          request(`/v1/cobertura/territorios?cicloId=${cycleId}`),
        ]);
      assert.equal(coverageResponse.status, 200);
      assert.equal(aceResponse.status, 200);
      assert.equal(territoryResponse.status, 200);
      const coverage = (await coverageResponse.json()) as {
        data: { visitasRealizadas: number };
      };
      const aceCoverage = (await aceResponse.json()) as {
        data: Array<{ visitasRealizadas: number }>;
      };
      const territoryCoverage = (await territoryResponse.json()) as {
        data: Array<{ visitasRealizadas: number }>;
      };
      assert.equal(coverage.data.visitasRealizadas, realizedTotal, cycleId);
      assert.equal(
        aceCoverage.data.reduce((sum, ace) => sum + ace.visitasRealizadas, 0),
        realizedTotal,
        cycleId,
      );
      assert.equal(
        territoryCoverage.data.reduce(
          (sum, territory) => sum + territory.visitasRealizadas,
          0,
        ),
        realizedTotal,
        cycleId,
      );
    }
  });

  test("cache de cobertura acerta e invalida após registrar visita", async () => {
    const cacheKey = `cacheCheck=${Date.now()}`;
    const path = `/v1/cobertura?cicloId=ciclo-2026-6&${cacheKey}`;
    const first = await request(path);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("x-cache"), "MISS");
    const firstBody = (await first.json()) as {
      data: { visitasRealizadas: number };
    };
    const second = await request(path);
    assert.equal(second.headers.get("x-cache"), "HIT");

    const visit = await request(
      "/v1/visitas",
      {
        method: "POST",
        body: JSON.stringify({
          imovelId: "property-1",
          cicloId: "ciclo-2026-6",
          acesso: "REALIZADO",
          dataAtividade: "2026-12-10",
          operationUuid: `cache-invalidation-${Date.now()}`,
        }),
      },
      "AGENTE_CAMPO",
    );
    assert.ok([200, 201].includes(visit.status));
    const afterWrite = await request(path);
    assert.equal(afterWrite.status, 200);
    assert.equal(afterWrite.headers.get("x-cache"), "MISS");
    const afterBody = (await afterWrite.json()) as {
      data: { visitasRealizadas: number };
    };
    assert.equal(
      afterBody.data.visitasRealizadas,
      firstBody.data.visitasRealizadas + 1,
    );
  });
});
