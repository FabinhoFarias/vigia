import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { createInMemoryDependencies } from "../../../hosts/hybrid-composition";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";
process.env.SENHA_DEMO = "vigia123";
process.env.API_GLOBAL_RATE_LIMIT_PER_MINUTE = "2";
process.env.API_MUTATION_RATE_LIMIT_PER_MINUTE = "1";
process.env.TRUST_PROXY = "false";

let globalApp: FastifyInstance;
let mutationApp: FastifyInstance;
let managerToken = "";
let recifeManagerToken = "";

before(async () => {
  const { buildApp } = await import("../../../server/fastify-app");
  globalApp = await buildApp(createInMemoryDependencies());
  const globalResults = await Promise.all([
    globalApp.inject({ method: "GET", url: "/health" }),
    globalApp.inject({ method: "GET", url: "/health" }),
  ]);
  assert.ok(globalResults.every((result) => result.statusCode === 200));

  process.env.API_GLOBAL_RATE_LIMIT_PER_MINUTE = "100";
  mutationApp = await buildApp(createInMemoryDependencies());
  const login = await mutationApp.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: {
      email: "gestor@vigia.local",
      password: "vigia123",
      role: "GESTOR",
    },
  });
  assert.equal(login.statusCode, 200, login.body);
  managerToken =
    login.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? "";
  assert.ok(managerToken);
  const recifeLogin = await mutationApp.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: {
      email: "gestor@recife.vigia.local",
      password: "vigia123",
      role: "GESTOR",
    },
  });
  assert.equal(recifeLogin.statusCode, 200, recifeLogin.body);
  recifeManagerToken =
    recifeLogin.headers["set-cookie"]
      ?.toString()
      .match(/vigia_access_token=([^;]+)/)?.[1] ?? "";
  assert.ok(recifeManagerToken);
});

after(async () => {
  await Promise.all([globalApp?.close(), mutationApp?.close()]);
  delete process.env.API_GLOBAL_RATE_LIMIT_PER_MINUTE;
  delete process.env.API_MUTATION_RATE_LIMIT_PER_MINUTE;
  delete process.env.TRUST_PROXY;
});

test("rajada global recebe 429 com Retry-After", async () => {
  const limited = await globalApp.inject({
    method: "GET",
    url: "/health",
    headers: { "x-forwarded-for": "198.51.100.20" },
  });
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.headers["retry-after"], "60");
  assert.equal(limited.json().error.code, "RATE_LIMITED");
});

test("mutação autenticada recebe 429 com resposta consistente", async () => {
  const url = "/v1/lagoa-de-itaenga/tarefas";
  const headers = { authorization: `Bearer ${managerToken}` };
  const first = await mutationApp.inject({
    method: "POST",
    url,
    headers,
    payload: {},
  });
  assert.equal(first.statusCode, 400);
  const limited = await mutationApp.inject({
    method: "POST",
    url,
    headers,
    payload: {},
  });
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.headers["retry-after"], "60");
  assert.equal(limited.json().error.code, "RATE_LIMITED");
  const otherTenant = await mutationApp.inject({
    method: "POST",
    url: "/v1/recife/tarefas",
    headers: {
      authorization: `Bearer ${recifeManagerToken}`,
      "x-forwarded-for": "203.0.113.55",
    },
    payload: {},
  });
  assert.equal(
    otherTenant.statusCode,
    400,
    "limite por ator/tenant não deve contaminar outro município nem aceitar XFF forjado como identidade",
  );
});

test("falhas repetidas de autenticação recebem 429 e Retry-After", async () => {
  const oldNodeEnv = process.env.NODE_ENV;
  const oldDemoMode = process.env.API_DEMO_MODE;
  const databaseUrlKeys = [
    "POSTGRES_PRISMA_URL",
    "POSTGRES_URL",
    "DATABASE_URL",
    "POSTGRES_URL_NON_POOLING",
  ] as const;
  const previousDatabaseUrls = databaseUrlKeys.map((key) => process.env[key]);
  let authApp: FastifyInstance | undefined;
  try {
    Reflect.set(process.env, "NODE_ENV", "development");
    process.env.API_DEMO_MODE = "true";
    for (const key of databaseUrlKeys) delete process.env[key];
    process.env.API_GLOBAL_RATE_LIMIT_PER_MINUTE = "100";
    const { buildApp } = await import("../../../server/fastify-app");
    const currentAuthApp = await buildApp(createInMemoryDependencies());
    authApp = currentAuthApp;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const deniedResponse = await currentAuthApp.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: {
          email: "gestor@vigia.local",
          password: "senha-incorreta",
          role: "GESTOR",
        },
      });
      assert.equal(deniedResponse.statusCode, 401);
    }
    const limited = await currentAuthApp.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: {
        email: "gestor@vigia.local",
        password: "senha-incorreta",
        role: "GESTOR",
      },
    });
    assert.equal(limited.statusCode, 429);
    assert.ok(Number(limited.headers["retry-after"]) > 0);
  } finally {
    await authApp?.close();
    if (oldNodeEnv === undefined)
      Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", oldNodeEnv);
    if (oldDemoMode === undefined) delete process.env.API_DEMO_MODE;
    else process.env.API_DEMO_MODE = oldDemoMode;
    for (const [index, key] of databaseUrlKeys.entries()) {
      const value = previousDatabaseUrls[index];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    process.env.API_GLOBAL_RATE_LIMIT_PER_MINUTE = "2";
  }
});
