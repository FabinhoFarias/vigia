import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import jwt from "jsonwebtoken";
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
  accessTokenFromCookie(response);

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

describe("VIGIA+ API — autenticação e RBAC", () => {
  test("cadastro institucional envia senha temporária e restringe a sessão até a troca inicial", async () => {
    const originalFetch = globalThis.fetch;
    const originalBrevoKey = process.env.BREVO_API_KEY;
    const originalSender = process.env.VIGIA_EMAIL_FROM;
    process.env.BREVO_API_KEY = "test-only-brevo-key";
    process.env.VIGIA_EMAIL_FROM = "vigia@example.test";
    let outbound: Record<string, unknown> = {};
    globalThis.fetch = (async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      outbound = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >;
      return new Response(JSON.stringify({ messageId: "mail-test-1" }), {
        status: 201,
      });
    }) as typeof fetch;
    try {
      let configuredDomain = "lagoa-login.example.test";
      const configured = await request(
        "/v1/configuracao-email",
        {
          method: "PUT",
          body: JSON.stringify({
            senderName: "Vigia teste",
            senderEmail: "vigia@example.test",
            brandName: "Vigia teste",
            brandColor: "#006B4F",
            appUrl: `https://${configuredDomain}`,
          }),
        },
        "ADMIN",
      );
      assert.equal(configured.status, 204);

      const municipalConfiguration = await request(
        "/v1/configuracao-municipal",
        {},
        "ADMIN",
      );
      assert.equal(municipalConfiguration.status, 200);
      const configurationBody = (await municipalConfiguration.json()) as {
        data: { institutionalAppUrl: string };
      };
      assert.equal(
        configurationBody.data.institutionalAppUrl,
        `https://${configuredDomain}`,
      );
      configuredDomain = "lagoa-login-updated.example.test";
      const domainUpdate = await request(
        "/v1/configuracao-municipal/dominio",
        {
          method: "PUT",
          body: JSON.stringify({ appUrl: `https://${configuredDomain}` }),
        },
        "ADMIN",
      );
      assert.equal(domainUpdate.status, 204);

      const unsupportedMfaPolicy = await request(
        "/v1/usuarios",
        {
          method: "POST",
          body: JSON.stringify({
            name: "Usuário com Política MFA",
            email: "mfa-policy@example.test",
            role: "GESTOR",
            unitId: "li-vigilancia-urbana",
            mfaRequired: true,
          }),
        },
        "ADMIN",
      );
      assert.equal(unsupportedMfaPolicy.status, 409);
      await unsupportedMfaPolicy.body?.cancel();

      const create = await request(
        "/v1/usuarios",
        {
          method: "POST",
          body: JSON.stringify({
            name: "Usuário Institucional Teste",
            email: "local-auth-test@example.test",
            role: "AGENTE_CAMPO",
            unitId: "li-vigilancia-urbana",
            cpf: "529.982.247-25",
            operationalFunctions: ["CAMPO", "DIGITACAO"],
            mfaRequired: false,
          }),
        },
        "ADMIN",
      );
      assert.equal(create.status, 201);
      const createdUser = (await create.json()) as {
        data: {
          id: string;
          emailStatus: string;
          cpf: string;
          operationalFunctions: string[];
          mfaEnabled: boolean;
        };
      };
      assert.equal(createdUser.data.emailStatus, "ENVIADO");
      assert.equal(createdUser.data.cpf, "52998224725");
      assert.deepEqual(createdUser.data.operationalFunctions, [
        "CAMPO",
        "DIGITACAO",
      ]);
      assert.equal(createdUser.data.mfaEnabled, false);
      const message = outbound as { htmlContent?: string };
      const temporaryPassword = message.htmlContent?.match(
        /Senha temporária: <strong>([^<]+)<\/strong>/,
      )?.[1];
      assert.ok(temporaryPassword);

      const loginResponse = await injectResponse(
        api,
        `${baseUrl}/v1/auth/login`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Vigia-Instance-Host": configuredDomain,
          },
          body: JSON.stringify({
            email: "local-auth-test@example.test",
            password: temporaryPassword,
          }),
        },
      );
      assert.equal(loginResponse.status, 200);
      const pendingToken = accessTokenFromCookie(loginResponse);
      const pendingIdentity = await requestWithUnscopedPath(
        `/v1/lagoa-de-itaenga/auth/me`,
        pendingToken,
      );
      assert.equal(pendingIdentity.status, 403);
      await pendingIdentity.body?.cancel();

      const changed = await requestWithUnscopedPath(
        "/v1/lagoa-de-itaenga/auth/first-access/password",
        pendingToken,
        {
          method: "POST",
          body: JSON.stringify({
            currentPassword: temporaryPassword,
            newPassword: "SenhaInstitucional-2026-Segura",
          }),
        },
      );
      assert.equal(changed.status, 200);
      const nextToken = accessTokenFromCookie(changed);
      const identity = await requestWithUnscopedPath(
        "/v1/lagoa-de-itaenga/auth/me",
        nextToken,
      );
      assert.equal(identity.status, 200);
      await identity.body?.cancel();
      const oldIdentity = await requestWithUnscopedPath(
        "/v1/lagoa-de-itaenga/auth/me",
        pendingToken,
      );
      assert.equal(oldIdentity.status, 401);
      await oldIdentity.body?.cancel();

      const updated = await request(
        `/v1/usuarios/${createdUser.data.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            name: "Usuário Institucional Editado",
            email: "local-auth-editado@example.test",
            role: "GESTOR",
            unitId: "li-vigilancia-urbana",
            cpf: "52998224725",
            operationalFunctions: ["LABORATORIO"],
          }),
        },
        "ADMIN",
      );
      assert.equal(updated.status, 200);
      const updatedUser = (await updated.json()) as {
        data: { name: string; role: string; operationalFunctions: string[] };
      };
      assert.equal(updatedUser.data.name, "Usuário Institucional Editado");
      assert.equal(updatedUser.data.role, "GESTOR");
      assert.deepEqual(updatedUser.data.operationalFunctions, ["LABORATORIO"]);

      const inactive = await request(
        `/v1/usuarios/${createdUser.data.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: "INATIVO" }),
        },
        "ADMIN",
      );
      assert.equal(inactive.status, 200);
      assert.equal(
        ((await inactive.json()) as { data: { active: boolean } }).data.active,
        false,
      );
      const activated = await request(
        `/v1/usuarios/${createdUser.data.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: "ATIVO" }),
        },
        "ADMIN",
      );
      assert.equal(activated.status, 200);
      assert.equal(
        ((await activated.json()) as { data: { active: boolean } }).data.active,
        true,
      );
    } finally {
      globalThis.fetch = originalFetch;
      if (originalBrevoKey === undefined) delete process.env.BREVO_API_KEY;
      else process.env.BREVO_API_KEY = originalBrevoKey;
      if (originalSender === undefined) delete process.env.VIGIA_EMAIL_FROM;
      else process.env.VIGIA_EMAIL_FROM = originalSender;
    }
  });
  test("todas as rotas municipais documentadas exigem autenticação", async () => {
    const specification = JSON.parse(
      readFileSync("api/openapi-v1.json", "utf8"),
    ) as {
      paths: Record<string, Record<string, unknown>>;
    };
    const methods = new Set(["get", "post", "put", "patch", "delete"]);
    const routes = Object.entries(specification.paths).flatMap(
      ([template, operations]) =>
        template.includes("{municipalityId}")
          ? Object.keys(operations)
              .filter((method) => methods.has(method))
              .map((method) => ({ method, template }))
          : [],
    );
    assert.ok(
      routes.length >= 50,
      "a matriz precisa cobrir todas as rotas municipais",
    );

    for (const { method, template } of routes) {
      const path = template
        .replaceAll("{municipalityId}", "lagoa-de-itaenga")
        .replaceAll("{id}", "route-test-id")
        .replaceAll("{operationUuid}", "route-test-operation");
      const response = await injectResponse(api, `${baseUrl}${path}`, {
        method: method.toUpperCase(),
        ...(method === "post" || method === "patch" || method === "put"
          ? {
              headers: { "Content-Type": "application/json" },
              body: "{}",
            }
          : {}),
      });
      assert.equal(response.status, 401, `${method.toUpperCase()} ${path}`);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/i);
      await response.body?.cancel();
    }
  });
  test("troca de perfil revoga a sessão anterior e mantém o escopo municipal", async () => {
    const loginResponse = await injectResponse(
      api,
      `${baseUrl}/v1/auth/login`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "gestor-troca@vigia.local",
          password: "vigia123",
          role: "GESTOR",
        }),
      },
    );
    assert.equal(loginResponse.status, 200);
    const priorToken = accessTokenFromCookie(loginResponse);

    const switchResponse = await requestWithUnscopedPath(
      "/v1/auth/switch-role",
      priorToken,
      {
        method: "POST",
        body: JSON.stringify({ role: "AGENTE_CAMPO" }),
      },
    );
    assert.equal(switchResponse.status, 200);
    const nextToken = accessTokenFromCookie(switchResponse);
    const identity = await requestWithUnscopedPath(
      "/v1/lagoa-de-itaenga/auth/me",
      nextToken,
    );
    assert.equal(identity.status, 200);
    const identityBody = (await identity.json()) as {
      data: { role: string; municipalityId: string };
    };
    assert.equal(identityBody.data.role, "AGENTE_CAMPO");
    assert.equal(identityBody.data.municipalityId, "lagoa-de-itaenga");

    const revokedIdentity = await requestWithUnscopedPath(
      "/v1/lagoa-de-itaenga/auth/me",
      priorToken,
    );
    assert.equal(revokedIdentity.status, 401);
  });
  test("erro de validação tem envelope estável e request_id correlacionável", async () => {
    const response = await request(
      "/v1/visitas",
      {
        method: "POST",
        headers: { "X-Request-Id": "contract-test-123" },
        body: JSON.stringify({
          imovelId: "property-1",
          cicloId: "ciclo-2026-6",
          acesso: "QUALQUER_COISA",
          deposito_A1: -1,
        }),
      },
      "AGENTE_CAMPO",
    );
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("x-request-id"), "contract-test-123");
    const body = (await response.json()) as {
      error: {
        code: string;
        message: string;
        request_id: string;
        fields: unknown[];
      };
    };
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.equal(body.error.request_id, "contract-test-123");
    assert.ok(body.error.fields.length >= 1);
  });
  test("gera request_id para chamadas sem identificador válido", async () => {
    const response = await request("/v1/rota-que-nao-existe");
    assert.equal(response.status, 404);
    assert.match(response.headers.get("x-request-id") ?? "", /^[\da-f-]{36}$/i);
    const body = (await response.json()) as {
      error: { code: string; request_id: string };
    };
    assert.equal(body.error.code, "NOT_FOUND");
    assert.equal(body.error.request_id, response.headers.get("x-request-id"));
  });
  test("BFF falha fechado quando a API de identidade está indisponível", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const previousBaseUrl = process.env.API_BASE_URL;
    const originalFetch = globalThis.fetch;
    process.env.API_BASE_URL = "http://127.0.0.1:1";
    globalThis.fetch = async () => {
      throw new Error("API indisponível no teste");
    };
    try {
      const response = await POST(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: {
            Origin: "http://localhost",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: "gestor@vigia.local",
            password: "vigia123",
            role: "GESTOR",
          }),
        }),
      );
      assert.equal(response.status, 503);
    } finally {
      globalThis.fetch = originalFetch;
      if (previousBaseUrl === undefined) delete process.env.API_BASE_URL;
      else process.env.API_BASE_URL = previousBaseUrl;
    }
  });
  test("cliente sem Origin continua obrigado a autenticar (CORS não é autorização)", async () => {
    const response = await requestWithUnscopedPath(
      "/v1/lagoa-de-itaenga/territorios",
      "",
      {
        headers: { Origin: "" },
      },
    );
    assert.equal(response.status, 401);
  });
  test("login mobile retorna Bearer curto, sem cookie, e permite revogação", async () => {
    const loginResponse = await injectResponse(
      api,
      `${baseUrl}/v1/auth/mobile/login`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "ace-mobile@vigia.local",
          password: "vigia123",
          role: "AGENTE_CAMPO",
        }),
      },
    );
    assert.equal(loginResponse.status, 200);
    assert.equal(loginResponse.headers.get("set-cookie"), null);
    assert.match(loginResponse.headers.get("cache-control") ?? "", /no-store/i);
    const issued = (await loginResponse.json()) as {
      access_token: string;
      token_type: string;
      expires_in: number;
      scope: string;
      municipality_id: string;
    };
    assert.equal(issued.token_type, "Bearer");
    assert.equal(issued.expires_in, 900);
    assert.equal(issued.municipality_id, "lagoa-de-itaenga");
    assert.ok(issued.scope.includes("visits:write"));

    const protectedResponse = await requestWithUnscopedPath(
      "/v1/lagoa-de-itaenga/territorios",
      issued.access_token,
    );
    assert.equal(protectedResponse.status, 200);

    const logoutResponse = await requestWithUnscopedPath(
      "/v1/lagoa-de-itaenga/auth/logout",
      issued.access_token,
      { method: "POST" },
    );
    assert.equal(logoutResponse.status, 204);
    const revokedResponse = await requestWithUnscopedPath(
      "/v1/lagoa-de-itaenga/territorios",
      issued.access_token,
    );
    assert.equal(revokedResponse.status, 401);
  });
  test("BFF de login consome a API HTTP e entrega sessão HttpOnly", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const previousBaseUrl = process.env.API_BASE_URL;
    const originalFetch = globalThis.fetch;
    process.env.API_BASE_URL = baseUrl;
    globalThis.fetch = async (input, init) =>
      injectResponse(
        api,
        input instanceof Request ? input.url : String(input),
        init,
      );
    try {
      const response = await POST(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: {
            Origin: "http://localhost",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: "vigia@email.com",
            password: "vigia123",
            role: "GESTOR",
          }),
        }),
      );
      assert.equal(response.status, 200);
      const body = (await response.json()) as { data: Record<string, unknown> };
      assert.equal("accessToken" in body.data, false);
      const cookie = response.headers.get("set-cookie") ?? "";
      assert.match(cookie, /vigia_access_token=/);
      assert.match(cookie, /httponly/i);
      assert.match(cookie, /samesite=lax/i);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/i);
    } finally {
      globalThis.fetch = originalFetch;
      if (previousBaseUrl === undefined) delete process.env.API_BASE_URL;
      else process.env.API_BASE_URL = previousBaseUrl;
    }
  });
  test("BFF rejeita origem cruzada e valida a entrada antes da chamada HTTP", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const makeRequest = (origin = "http://localhost", body = {}) =>
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    assert.equal((await POST(makeRequest("https://evil.test"))).status, 403);
    assert.equal(
      (
        await POST(
          makeRequest("http://localhost", {
            email: "not-an-email",
            password: "short",
            role: "GESTOR",
          }),
        )
      ).status,
      400,
    );
  });
  test("aumenta progressivamente o bloqueio após ciclos repetidos de falha", async () => {
    const { InMemoryLoginAttemptStore } = await import(
      "@/api/core/adapters/mock/in-memory-login-attempt-store"
    );
    const store = new InMemoryLoginAttemptStore();
    const key = "attempts-progressive-lockout-test";
    let now = 1_000_000;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await store.recordFailure(key, now);
    }
    const firstLockout = await store.status(key, now);
    assert.equal(firstLockout.allowed, false);
    assert.equal(firstLockout.retryAfterSeconds, 15 * 60);

    now += 15 * 60 * 1000;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await store.recordFailure(key, now);
    }
    const secondLockout = await store.status(key, now);
    assert.equal(secondLockout.allowed, false);
    assert.equal(secondLockout.retryAfterSeconds, 30 * 60);
  });
  test("logout do BFF expira o cookie de sessão", async () => {
    const { POST } = await import("@/app/api/auth/logout/route");
    const response = await POST(
      new Request("http://localhost/api/auth/logout", {
        method: "POST",
        headers: { Origin: "http://localhost" },
      }),
    );
    assert.equal(response.status, 204);
    const cookie = response.headers.get("set-cookie") ?? "";
    assert.match(cookie, /vigia_access_token=/);
    assert.match(cookie, /max-age=0/i);
    assert.match(cookie, /httponly/i);
  });
  test("health não exige token", async () => {
    const response = await request("/health");
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      status: string;
      modules: Record<string, string>;
    };
    assert.equal(body.status, "ok");
    assert.deepEqual(body.modules, {
      territorios: "mock",
      campo: "mock",
      estoque: "mock",
      laboratorio: "mock",
      gestao: "mock",
    });
  });
  test("rejeita requisição protegida sem autenticação", async () => {
    const response = await request("/v1/usuarios", {}, null);
    assert.equal(response.status, 401);
  });
  test("rejeita credencial inválida", async () => {
    const response = await request("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "gestor@vigia.local",
        password: "senha-incorreta",
        role: "GESTOR",
      }),
    });
    assert.equal(response.status, 401);
  });
  test("rejeita JWT assinado sem municipalityId ou platformId", async () => {
    const baseClaims = {
      sub: "principal-incompleto",
      email: "principal@vigia.local",
      role: "GESTOR",
      clientType: "WEB",
      scopes: ["territory:read"],
      secretariaIds: [],
      unidadeIds: [],
      jti: "principal-incompleto-jti",
    };
    const secret = process.env.API_JWT_SECRET!;
    const incompleteTokens = [
      jwt.sign({ ...baseClaims, platformId: "plataforma-vigia" }, secret, {
        algorithm: "HS256",
        issuer: "vigia-plus-api",
        audience: "vigia-plus-frontends",
        expiresIn: 600,
      }),
      jwt.sign({ ...baseClaims, municipalityId: "lagoa-de-itaenga" }, secret, {
        algorithm: "HS256",
        issuer: "vigia-plus-api",
        audience: "vigia-plus-frontends",
        expiresIn: 600,
      }),
    ];

    for (const token of incompleteTokens) {
      const response = await requestWithUnscopedPath(
        "/v1/lagoa-de-itaenga/territorios",
        token,
      );
      assert.equal(response.status, 401);
    }
  });
  test("provedor demo mantém login por perfil, senha local e claims esperadas", async () => {
    const { createDemoLogin: createDemoLoginAdapter } = await import(
      "@/api/core/adapters/mock/mock-demo-auth"
    );
    const { JwtTokenService } = await import(
      "@/api/core/adapters/mock/jwt-token-service"
    );
    const { createMockDatabase } = await import(
      "@/api/database/mock/create-mock-database"
    );
    const tokens = new JwtTokenService();
    const database = createMockDatabase();
    const createDemoLogin = (email: string, password: string, role: string) =>
      createDemoLoginAdapter(
        email,
        password,
        role,
        "WEB",
        tokens,
        (municipalityId, userId) =>
          database.userScopes[municipalityId]?.[userId] ?? {
            secretariaIds: [],
            unidadeIds: [],
          },
      );
    const roles = [
      "ADMIN",
      "GESTOR",
      "AGENTE_CAMPO",
      "LABORATORISTA",
      "DIGITADOR",
      "EPIDEMIOLOGISTA",
    ];

    for (const role of roles) {
      const result = createDemoLogin("demo@vigia.local", "vigia123", role);
      assert.equal(result.ok, true, `perfil ${role} deve autenticar no mock`);
      if (!result.ok) continue;
      const principal = tokens.verifyToken(result.token);
      assert.equal(principal?.role, role);
      assert.equal(principal?.municipalityId, "lagoa-de-itaenga");
      assert.ok(principal?.scopes.includes("territory:read"));
      assert.ok(principal?.secretariaIds.length);
      assert.ok(principal?.unidadeIds.length);
    }

    const originalPassword = process.env.SENHA_DEMO;
    const originalDemoMode = process.env.API_DEMO_MODE;
    const originalNodeEnv = process.env.NODE_ENV;
    try {
      Reflect.set(process.env, "NODE_ENV", "test");
      delete process.env.SENHA_DEMO;
      assert.equal(
        createDemoLogin("demo@vigia.local", "vigia-demo-local", "GESTOR").ok,
        true,
        "senha local documentada continua disponível no mock",
      );

      Reflect.set(process.env, "NODE_ENV", "production");
      delete process.env.API_DEMO_MODE;
      const disabled = createDemoLogin(
        "demo@vigia.local",
        "vigia-demo-local",
        "GESTOR",
      );
      assert.equal(disabled.ok, false);
      if (!disabled.ok) assert.equal(disabled.status, 503);

      process.env.API_DEMO_MODE = "true";
      process.env.SENHA_DEMO = "curta";
      const weakPassword = createDemoLogin(
        "demo@vigia.local",
        "curta",
        "GESTOR",
      );
      assert.equal(weakPassword.ok, false);
      if (!weakPassword.ok) assert.equal(weakPassword.status, 503);

      process.env.SENHA_DEMO = "senha-demo-segura-para-producao";
      assert.equal(
        createDemoLogin(
          "demo@vigia.local",
          "senha-demo-segura-para-producao",
          "GESTOR",
        ).ok,
        true,
      );
    } finally {
      Reflect.set(process.env, "NODE_ENV", originalNodeEnv ?? "test");
      if (originalPassword === undefined) delete process.env.SENHA_DEMO;
      else process.env.SENHA_DEMO = originalPassword;
      if (originalDemoMode === undefined) delete process.env.API_DEMO_MODE;
      else process.env.API_DEMO_MODE = originalDemoMode;
    }
  });
  test("aplica autorização por perfil", async () => {
    const response = await request("/v1/usuarios", {}, "AGENTE_CAMPO");
    assert.equal(response.status, 403);
    const visits = await request(
      "/v1/imoveis?page=1&limit=10",
      {},
      "AGENTE_CAMPO",
    );
    assert.equal(visits.status, 200);
  });
  test("aplica a matriz de permissões em rotas representativas de cada domínio", async () => {
    const cases: Array<[string, string[]]> = [
      ["/v1/usuarios", ["ADMIN"]],
      ["/v1/configuracao-municipal", ["ADMIN", "LABORATORISTA"]],
      [
        "/v1/usuarios/aces",
        ["ADMIN", "GESTOR", "AGENTE_CAMPO", "DIGITADOR", "EPIDEMIOLOGISTA"],
      ],
      ["/v1/imoveis", ["ADMIN", "GESTOR", "AGENTE_CAMPO", "DIGITADOR"]],
      ["/v1/visitas", ["ADMIN", "GESTOR", "AGENTE_CAMPO", "DIGITADOR"]],
      ["/v1/amostras", ["ADMIN", "GESTOR", "LABORATORISTA"]],
      ["/v1/estoque", ["ADMIN", "GESTOR"]],
      [
        "/v1/planejamento/ciclos",
        ["ADMIN", "GESTOR", "AGENTE_CAMPO", "DIGITADOR"],
      ],
      ["/v1/mapas", ["ADMIN", "GESTOR", "AGENTE_CAMPO", "EPIDEMIOLOGISTA"]],
      ["/v1/diagnostico", ["ADMIN", "GESTOR", "EPIDEMIOLOGISTA"]],
      [
        "/v1/relatorios/diario",
        ["ADMIN", "GESTOR", "AGENTE_CAMPO", "DIGITADOR", "EPIDEMIOLOGISTA"],
      ],
    ];

    for (const [path, allowedRoles] of cases) {
      for (const role of [
        "ADMIN",
        "GESTOR",
        "AGENTE_CAMPO",
        "LABORATORISTA",
        "DIGITADOR",
        "EPIDEMIOLOGISTA",
      ]) {
        const response = await request(path, {}, role);
        assert.equal(
          response.status,
          allowedRoles.includes(role) ? 200 : 403,
          `${role} → ${path}`,
        );
        await response.body?.cancel();
      }
    }
  });
});
