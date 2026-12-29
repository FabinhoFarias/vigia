import assert from "node:assert/strict";
import { test } from "node:test";

test("BFF remove role do payload quando há banco institucional configurado", async () => {
  const route = await import("@/app/api/auth/login/route");
  const oldPostgresUrl = process.env.POSTGRES_URL;
  const oldApiBaseUrl = process.env.API_BASE_URL;
  const oldNodeEnv = process.env.NODE_ENV;
  const oldFetch = globalThis.fetch;
  let forwardedBody: Record<string, unknown> | undefined;
  try {
    process.env.POSTGRES_URL = "configured-for-test";
    Reflect.set(process.env, "NODE_ENV", "development");
    process.env.API_BASE_URL = "https://api.example.test";
    globalThis.fetch = async (_input, init) => {
      forwardedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({ data: { user: { role: "GESTOR" } } }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    };
    const request = new Request("https://vigia.example.test/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://vigia.example.test",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: "gestor@example.test",
        password: "temporary-password",
        municipalityId: "vigia-teste",
        role: "ADMIN",
      }),
    });

    const response = await route.POST(request);
    assert.equal(response.status, 200);
    assert.deepEqual(forwardedBody, {
      email: "gestor@example.test",
      password: "temporary-password",
      municipalityId: "vigia-teste",
    });
  } finally {
    globalThis.fetch = oldFetch;
    if (oldPostgresUrl === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = oldPostgresUrl;
    if (oldApiBaseUrl === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = oldApiBaseUrl;
    if (oldNodeEnv === undefined)
      Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", oldNodeEnv);
  }
});

test("tela institucional não oferece seleção de perfil quando o banco está configurado", async () => {
  const page = await import("@/app/login/page");
  const oldPostgresUrl = process.env.POSTGRES_URL;
  const oldDemoMode = process.env.API_DEMO_MODE;
  try {
    process.env.POSTGRES_URL = "configured-for-test";
    process.env.API_DEMO_MODE = "true";
    const element = page.default() as {
      props: { children: { props: { allowDemoRoleSelection: boolean } } };
    };
    assert.equal(element.props.children.props.allowDemoRoleSelection, false);
  } finally {
    if (oldPostgresUrl === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = oldPostgresUrl;
    if (oldDemoMode === undefined) delete process.env.API_DEMO_MODE;
    else process.env.API_DEMO_MODE = oldDemoMode;
  }
});
