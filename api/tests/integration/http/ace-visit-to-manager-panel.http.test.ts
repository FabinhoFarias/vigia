import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

let buildApp: typeof import("@/api/server/fastify-app").buildApp;
let createMockApiDependencies: typeof import("@/api/hosts/api-dependencies").createMockApiDependencies;
let api: FastifyInstance;
let aceToken = "";
let managerToken = "";
let adminToken = "";

async function request(path: string, token: string, options: RequestInit = {}) {
  const target = new URL(path, "http://api.test");
  const scopedPath = target.pathname.replace(
    /^\/v1(?=\/)/,
    "/v1/lagoa-de-itaenga",
  );
  const reply = await api.inject({
    method: options.method ?? "GET",
    url: `${scopedPath}${target.search}`,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "content-type": "application/json" } : {}),
    },
    ...(options.body ? { payload: options.body as string } : {}),
  });
  return new Response(reply.body, {
    status: reply.statusCode,
    headers: new Headers(reply.headers as HeadersInit),
  });
}

async function login(
  role: "ADMIN" | "GESTOR" | "AGENTE_CAMPO",
  email = role === "ADMIN"
    ? "admin@vigia.local"
    : role === "GESTOR"
      ? "gestor@vigia.local"
      : "agente_campo@vigia.local",
) {
  const reply = await api.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: { email, password: "vigia123", role },
  });
  assert.equal(reply.statusCode, 200);
  const cookie = String(reply.headers["set-cookie"] ?? "");
  const token = cookie.match(/vigia_access_token=([^;]+)/)?.[1];
  assert.ok(token);
  return token;
}

before(async () => {
  ({ buildApp } = await import("@/api/server/fastify-app"));
  ({ createMockApiDependencies } = await import(
    "@/api/hosts/api-dependencies"
  ));
  api = await buildApp(createMockApiDependencies());
  adminToken = await login("ADMIN");
  managerToken = await login("GESTOR");
  aceToken = await login("AGENTE_CAMPO");
});

after(async () => {
  await api.close();
});

test("fora do expediente, modo local abre ficha sem revelar dados do morador", async () => {
  const before = process.env.NODE_ENV;
  try {
    const denied = await request(
      "/v1/imoveis/property-377?now=2026-12-16T02%3A00%3A00.000Z",
      aceToken,
    );
    assert.equal(denied.status, 200);
    const deniedBody = (await denied.json()) as {
      data: {
        statusConsultaMoradores: string;
        codigoBloqueio: string;
        moradoresResponsaveis: unknown[];
      };
    };
    assert.equal(deniedBody.data.statusConsultaMoradores, "FORA_DO_EXPEDIENTE");
    assert.equal(deniedBody.data.codigoBloqueio, "ACCESS_OUTSIDE_WORK_HOURS");
    assert.deepEqual(deniedBody.data.moradoresResponsaveis, []);

    Reflect.set(process.env, "NODE_ENV", "development");
    const localDemo = await request(
      "/v1/imoveis/property-377?now=2026-12-16T02%3A00%3A00.000Z",
      aceToken,
    );
    assert.equal(localDemo.status, 200);
    const body = (await localDemo.json()) as {
      data: {
        exibirDadosMoradorParaAce: boolean;
        statusConsultaMoradores: string;
        moradorResponsavel: {
          visivel: boolean;
          motivoOcultacao: string;
          nome?: string;
          cpf?: string;
        };
      };
    };
    assert.equal(body.data.exibirDadosMoradorParaAce, true);
    assert.equal(body.data.statusConsultaMoradores, "FORA_DO_EXPEDIENTE");
    assert.equal(body.data.moradorResponsavel.visivel, false);
    assert.equal(
      body.data.moradorResponsavel.motivoOcultacao,
      "FORA_DO_EXPEDIENTE",
    );
    assert.equal(body.data.moradorResponsavel.nome, undefined);
    assert.equal(body.data.moradorResponsavel.cpf, undefined);
  } finally {
    Reflect.set(process.env, "NODE_ENV", before);
  }
});

test("política municipal controla consulta de múltiplos moradores pelo ACE", async () => {
  const configurationResponse = await request(
    "/v1/configuracao-municipal",
    adminToken,
  );
  assert.equal(configurationResponse.status, 200);
  const configurationBody = (await configurationResponse.json()) as {
    data: { residentPrivacy: Record<string, unknown> };
  };
  const original = configurationBody.data.residentPrivacy;
  const allowedPolicy = {
    ...original,
    exibirDadosMoradorParaAce: true,
    mascararCpfParaAce: true,
    horarioInicio: "00:00",
    horarioFim: "23:59",
    diasPermitidos: ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"],
    vigenciaAtiva: true,
  };
  const queryTime = "?now=2026-12-16T12%3A00%3A00.000Z";

  try {
    const coveragePath = "/v1/cobertura?cicloId=ciclo-2026-6";
    const coverageMiss = await request(coveragePath, managerToken);
    assert.equal(coverageMiss.headers.get("x-cache"), "MISS");
    const coverageHit = await request(coveragePath, managerToken);
    assert.equal(coverageHit.headers.get("x-cache"), "HIT");

    const enableResponse = await request(
      "/v1/configuracao-municipal",
      adminToken,
      { method: "PUT", body: JSON.stringify(allowedPolicy) },
    );
    assert.equal(enableResponse.status, 200);
    const freshCoverage = await request(coveragePath, managerToken);
    assert.equal(
      freshCoverage.headers.get("x-cache"),
      "MISS",
      "a alteração da política municipal invalida leituras armazenadas",
    );

    const maskedResponse = await request(
      `/v1/imoveis/property-1${queryTime}`,
      aceToken,
    );
    assert.equal(maskedResponse.status, 200);
    const maskedBody = (await maskedResponse.json()) as {
      data: {
        exibirDadosMoradorParaAce: boolean;
        mascararCpfParaAce: boolean;
        fonteDadosMoradores: string;
        fonteAtualizadaEm: string;
        consultadoEm: string;
        dadosDemonstrativos: boolean;
        atualizacaoFonte: string;
        statusConsultaMoradores: string;
        moradoresResponsaveis: Array<{
          visivel: boolean;
          nomeCompleto?: string;
          cpf?: string;
        }>;
      };
    };
    assert.equal(maskedBody.data.exibirDadosMoradorParaAce, true);
    assert.equal(maskedBody.data.mascararCpfParaAce, true);
    assert.equal(
      maskedBody.data.fonteDadosMoradores,
      "Atenção Básica — demonstração mock",
    );
    assert.equal(maskedBody.data.fonteAtualizadaEm, "2026-01-01T12:00:00.000Z");
    assert.equal(maskedBody.data.dadosDemonstrativos, true);
    assert.equal(maskedBody.data.atualizacaoFonte, "SIMULADA");
    assert.equal(maskedBody.data.statusConsultaMoradores, "DISPONIVEL");
    assert.equal(typeof maskedBody.data.consultadoEm, "string");
    assert.equal(maskedBody.data.moradoresResponsaveis.length, 2);
    assert(
      maskedBody.data.moradoresResponsaveis.every(
        (resident) => resident.visivel,
      ),
    );
    assert(
      maskedBody.data.moradoresResponsaveis.every(
        (resident) => resident.nomeCompleto,
      ),
    );
    assert(
      maskedBody.data.moradoresResponsaveis.every((resident) =>
        resident.cpf?.startsWith("***."),
      ),
    );

    const secondBlockResponse = await request(
      `/v1/imoveis/property-100${queryTime}`,
      aceToken,
    );
    assert.equal(secondBlockResponse.status, 200);
    const secondBlockBody = (await secondBlockResponse.json()) as {
      data: {
        moradoresResponsaveis: Array<{
          visivel: boolean;
          nomeCompleto?: string;
          cpf?: string;
        }>;
      };
    };
    assert.equal(secondBlockBody.data.moradoresResponsaveis.length, 2);
    assert(
      secondBlockBody.data.moradoresResponsaveis.every(
        (resident) => resident.visivel && resident.nomeCompleto && resident.cpf,
      ),
    );

    const unmaskedPolicy = { ...allowedPolicy, mascararCpfParaAce: false };
    const unmaskResponse = await request(
      "/v1/configuracao-municipal",
      adminToken,
      { method: "PUT", body: JSON.stringify(unmaskedPolicy) },
    );
    assert.equal(unmaskResponse.status, 200);
    const unmaskedResponse = await request(
      `/v1/imoveis/property-1${queryTime}`,
      aceToken,
    );
    const unmaskedBody = (await unmaskedResponse.json()) as {
      data: { moradoresResponsaveis: Array<{ cpf?: string }> };
    };
    assert(
      unmaskedBody.data.moradoresResponsaveis.every((resident) =>
        /^\d{11}$/.test(resident.cpf ?? ""),
      ),
    );

    const disabledPolicy = {
      ...unmaskedPolicy,
      exibirDadosMoradorParaAce: false,
    };
    const disableResponse = await request(
      "/v1/configuracao-municipal",
      adminToken,
      { method: "PUT", body: JSON.stringify(disabledPolicy) },
    );
    assert.equal(disableResponse.status, 200);
    const hiddenResponse = await request(
      `/v1/imoveis/property-1${queryTime}`,
      aceToken,
    );
    const hiddenText = await hiddenResponse.text();
    assert.equal(hiddenResponse.status, 200);
    const hiddenBody = JSON.parse(hiddenText) as {
      data: {
        exibirDadosMoradorParaAce: boolean;
        moradoresResponsaveis: unknown[];
        moradorResponsavel: { nomeCompleto?: string; cpf?: string };
      };
    };
    assert.equal(hiddenBody.data.exibirDadosMoradorParaAce, false);
    assert.deepEqual(hiddenBody.data.moradoresResponsaveis, []);
    assert.equal(hiddenBody.data.moradorResponsavel.nomeCompleto, undefined);
    assert.equal(hiddenBody.data.moradorResponsavel.cpf, undefined);
    assert.doesNotMatch(hiddenText, /nomeCompleto|cpfCifrado/);

    await request("/v1/configuracao-municipal", adminToken, {
      method: "PUT",
      body: JSON.stringify({
        ...disabledPolicy,
        horarioInicio: "09:00",
        horarioFim: "17:00",
      }),
    });
    const managerResponse = await request(
      "/v1/imoveis/property-1?now=2026-12-16T02%3A00%3A00.000Z",
      managerToken,
    );
    assert.equal(managerResponse.status, 200);
    const managerBody = (await managerResponse.json()) as {
      data: {
        statusConsultaMoradores: string;
        moradoresResponsaveis: Array<{
          visivel: boolean;
          nomeCompleto?: string;
        }>;
      };
    };
    assert.equal(managerBody.data.statusConsultaMoradores, "DISPONIVEL");
    assert.equal(managerBody.data.moradoresResponsaveis.length, 2);
    assert(
      managerBody.data.moradoresResponsaveis.every(
        (resident) => resident.visivel && resident.nomeCompleto,
      ),
    );
  } finally {
    const restoreResponse = await request(
      "/v1/configuracao-municipal",
      adminToken,
      { method: "PUT", body: JSON.stringify(original) },
    );
    assert.equal(restoreResponse.status, 200);
  }
});

test("visita do ACE persiste estado, invalida cache e atualiza cobertura do gestor", async () => {
  const cycleId = "ciclo-2026-6";
  const cycleKey = "2026-6";
  const propertyResponse = await request("/v1/imoveis", aceToken);
  assert.equal(propertyResponse.status, 200);
  const propertyBody = (await propertyResponse.json()) as {
    data: Array<{
      id: string;
      visitasPorCiclo?: Record<string, { acesso: string } | null>;
    }>;
  };
  const pendingProperty = propertyBody.data.find(
    (property) => property.visitasPorCiclo?.[cycleKey] === null,
  );
  assert.ok(pendingProperty, "o ACE deve ter imóvel pendente no ciclo ativo");

  const coverageBeforeResponse = await request(
    `/v1/cobertura?cicloId=${cycleId}`,
    managerToken,
  );
  const acesBeforeResponse = await request(
    `/v1/cobertura/aces?cicloId=${cycleId}`,
    managerToken,
  );
  assert.equal(coverageBeforeResponse.headers.get("x-cache"), "MISS");
  assert.equal(acesBeforeResponse.headers.get("x-cache"), "MISS");
  const coverageBefore = (await coverageBeforeResponse.json()) as {
    data: { visitasRealizadas: number; visitados: number; pendentes: number };
  };
  const acesBefore = (await acesBeforeResponse.json()) as {
    data: Array<{ id: string; visitasRealizadas: number }>;
  };
  const tokenClaims = JSON.parse(
    Buffer.from(aceToken.split(".")[1]!, "base64url").toString("utf8"),
  ) as { sub: string };
  const aceBefore = acesBefore.data.find((ace) => ace.id === tokenClaims.sub);
  assert.ok(aceBefore);

  const visitResponse = await request("/v1/visitas", aceToken, {
    method: "POST",
    body: JSON.stringify({
      imovelId: pendingProperty.id,
      cicloId: cycleId,
      acesso: "REALIZADO",
      dataAtividade: "2026-12-15",
      horaEntrada: "10:00",
      observacoes: "Solicito conferência do gestor sobre este imóvel.",
      imovelInspecionado: "S",
      deposito_A1: "1",
      operationUuid: `ace-panel-worked-${Date.now()}`,
    }),
  });
  assert.equal(visitResponse.status, 201);

  const workedPropertyResponse = await request(
    `/v1/imoveis/${pendingProperty.id}?now=2026-12-15T12%3A00%3A00.000Z`,
    aceToken,
  );
  const workedPropertyText = await workedPropertyResponse.text();
  assert.equal(workedPropertyResponse.status, 200, workedPropertyText);
  const workedProperty = JSON.parse(workedPropertyText) as {
    data: {
      situacao?: string;
      ultimaVisita?: {
        formulario?: { observacoes?: string };
      };
      visitasPorCiclo?: Record<string, { situacao?: string } | null>;
    };
  };
  assert.equal(
    workedProperty.data.visitasPorCiclo?.[cycleKey]?.situacao,
    "TRABALHADO",
    JSON.stringify(workedProperty.data),
  );
  assert.equal(
    workedProperty.data.ultimaVisita?.formulario?.observacoes,
    "Solicito conferência do gestor sobre este imóvel.",
  );

  const coverageAfterResponse = await request(
    `/v1/cobertura?cicloId=${cycleId}`,
    managerToken,
  );
  const acesAfterResponse = await request(
    `/v1/cobertura/aces?cicloId=${cycleId}`,
    managerToken,
  );
  assert.equal(coverageAfterResponse.headers.get("x-cache"), "MISS");
  assert.equal(acesAfterResponse.headers.get("x-cache"), "MISS");
  const coverageAfter = (await coverageAfterResponse.json()) as {
    data: { visitasRealizadas: number; visitados: number; pendentes: number };
  };
  const acesAfter = (await acesAfterResponse.json()) as {
    data: Array<{ id: string; visitasRealizadas: number }>;
  };
  const aceAfter = acesAfter.data.find((ace) => ace.id === tokenClaims.sub);
  assert.ok(aceAfter);
  assert.equal(
    coverageAfter.data.visitasRealizadas,
    coverageBefore.data.visitasRealizadas + 1,
  );
  assert.equal(coverageAfter.data.visitados, coverageBefore.data.visitados + 1);
  assert.equal(coverageAfter.data.pendentes, coverageBefore.data.pendentes - 1);
  assert.equal(aceAfter.visitasRealizadas, aceBefore.visitasRealizadas + 1);

  const refusalProperty = propertyBody.data.find(
    (property) =>
      property.id !== pendingProperty.id &&
      property.visitasPorCiclo?.[cycleKey] === null,
  );
  assert.ok(
    refusalProperty,
    "deve haver outro imóvel pendente para a tentativa",
  );
  const pendingBeforeRefusal = coverageAfter.data.pendentes;
  const refusal = await request("/v1/visitas", aceToken, {
    method: "POST",
    body: JSON.stringify({
      imovelId: refusalProperty.id,
      cicloId: cycleId,
      acesso: "FECHADO",
      dataAtividade: "2026-12-15",
      operationUuid: `ace-panel-closed-${Date.now()}`,
    }),
  });
  assert.equal(refusal.status, 201);
  const closedPropertyResponse = await request(
    `/v1/imoveis/${refusalProperty.id}?now=2026-12-15T12%3A00%3A00.000Z`,
    aceToken,
  );
  const closedProperty = (await closedPropertyResponse.json()) as {
    data: { visitasPorCiclo?: Record<string, { situacao?: string } | null> };
  };
  assert.equal(
    closedProperty.data.visitasPorCiclo?.[cycleKey]?.situacao,
    "FECHADA",
  );
  const afterRefusalResponse = await request(
    `/v1/cobertura?cicloId=${cycleId}`,
    managerToken,
  );
  assert.equal(afterRefusalResponse.headers.get("x-cache"), "MISS");
  const afterRefusal = (await afterRefusalResponse.json()) as {
    data: { pendentes: number; visitasRealizadas: number };
  };
  assert.equal(afterRefusal.data.pendentes, pendingBeforeRefusal);
  assert.equal(
    afterRefusal.data.visitasRealizadas,
    coverageAfter.data.visitasRealizadas,
  );
});

test("aceita ciclo público sem prefixo e normaliza imóvel numérico", async () => {
  const propertyResponse = await request("/v1/imoveis", aceToken);
  const propertyBody = (await propertyResponse.json()) as {
    data: Array<{ id: string }>;
  };
  const numericProperty = propertyBody.data.find(
    (property) => property.id === "property-377",
  );
  assert.ok(numericProperty);

  const visitResponse = await request("/v1/visitas", aceToken, {
    method: "POST",
    body: JSON.stringify({
      imovelId: "property-377",
      cicloId: "2026-6",
      acesso: "REALIZADO",
      dataAtividade: "2026-12-15",
      horaEntrada: "10:00",
      imovelInspecionado: "S",
      operationUuid: `ace-cycle-key-${Date.now()}`,
    }),
  });
  const responseBody = await visitResponse.text();
  assert.equal(visitResponse.status, 201, responseBody);
  const recorded = JSON.parse(responseBody) as {
    data: {
      imovel_id?: string;
      ciclo_id?: string;
      imovelId?: string;
      cicloId?: string;
    };
  };
  assert.equal(
    recorded.data.imovel_id ?? recorded.data.imovelId,
    "property-377",
  );
  assert.equal(recorded.data.ciclo_id ?? recorded.data.cicloId, "ciclo-2026-6");

  const propertyAfterResponse = await request(
    "/v1/imoveis/property-377?now=2026-12-15T12%3A00%3A00.000Z",
    aceToken,
  );
  assert.equal(propertyAfterResponse.status, 200);
  const propertyAfter = (await propertyAfterResponse.json()) as {
    data: { visitasPorCiclo?: Record<string, { situacao?: string } | null> };
  };
  assert.equal(
    propertyAfter.data.visitasPorCiclo?.["2026-6"]?.situacao,
    "TRABALHADO",
  );

  const normalizedCoverage = await request(
    "/v1/cobertura?cicloId=2026-6",
    managerToken,
  );
  assert.equal(normalizedCoverage.status, 200);
  const normalizedCoverageData = (await normalizedCoverage.json()) as {
    data: { cicloId?: string };
  };
  assert.equal(normalizedCoverageData.data.cicloId, "ciclo-2026-6");

  const normalizedReport = await request(
    "/v1/relatorios/ciclo?cicloId=2026-6",
    managerToken,
  );
  assert.equal(normalizedReport.status, 200);
});
