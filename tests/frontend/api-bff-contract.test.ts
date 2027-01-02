import assert from "node:assert/strict";
import { test } from "node:test";
import {
  apiResponseHeaders,
  bffErrorResponse,
  callApi,
  normalizeApiErrorPayload,
} from "@/app/api/bff-client";
import { buildReadCacheKey } from "@/api/core/adapters/http/scoped-read-response";

test("BFF propaga request IDs validados sem encaminhar headers internos", () => {
  const request = new Request("https://vigia.test/api/recurso", {
    headers: { "x-request-id": "req-1234" },
  });
  const upstream = new Response(null, {
    headers: {
      "x-request-id": "req-1234",
      "x-internal-trace": "private",
    },
  });

  const headers = apiResponseHeaders(request, upstream);
  assert.equal(headers.get("x-request-id"), "req-1234");
  assert.equal(headers.get("x-api-request-id"), "req-1234");
  assert.equal(headers.get("x-internal-trace"), null);
  assert.match(headers.get("cache-control") ?? "", /no-store/);
  assert.match(headers.get("vary") ?? "", /Host/);
});

test("BFF preserva Retry-After numérico sem encaminhar cookies upstream", () => {
  const request = new Request("https://vigia.test/api/recurso");
  const upstream = new Response(null, {
    status: 429,
    headers: {
      "retry-after": "27",
      "set-cookie": "private-cookie=value",
    },
  });
  const headers = apiResponseHeaders(request, upstream);
  assert.equal(headers.get("retry-after"), "27");
  assert.equal(headers.get("set-cookie"), null);
});

test("BFF preserva código público e remove detalhes sensíveis do erro upstream", () => {
  const normalized = normalizeApiErrorPayload(
    {
      error: {
        code: "PERSISTENCE_CHECK_CONFLICT",
        message: "Falha no PostgreSQL em postgres://private-host/database",
        request_id: "api-req-5678",
      },
    },
    409,
  );

  assert.deepEqual(normalized.error, {
    code: "PERSISTENCE_CHECK_CONFLICT",
    message: "A operação conflita com os dados atuais.",
    request_id: "api-req-5678",
  });
});

test("erros 403, 409 e 429 mantêm status/código e sanitizam mensagem", () => {
  const cases = [
    [403, "FORBIDDEN"],
    [409, "PERSISTENCE_CHECK_CONFLICT"],
    [429, "RATE_LIMITED"],
  ] as const;
  for (const [status, code] of cases) {
    const body = normalizeApiErrorPayload(
      { error: { code, message: "token=eyJabcdefghijklmno1234567890" } },
      status,
    );
    assert.equal(body.error.code, code);
    assert.notEqual(body.error.message, "token=eyJabcdefghijklmno1234567890");
  }
});

test("chaves de leitura separam host e município além de papel/visibilidade", () => {
  const scope = {
    tenantId: "tenant-a",
    role: "GESTOR",
    visibilityScope: "actor-a:unit-a",
    policyVersion: "policy-v1",
    host: "a.vigia.test",
  };
  const base = {
    scope,
    resource: "dashboard",
    query: { year: 2027 },
  };
  const keys = [
    buildReadCacheKey(base),
    buildReadCacheKey({ ...base, scope: { ...scope, tenantId: "tenant-b" } }),
    buildReadCacheKey({ ...base, scope: { ...scope, host: "b.vigia.test" } }),
    buildReadCacheKey({ ...base, scope: { ...scope, role: "ADMIN" } }),
    buildReadCacheKey({
      ...base,
      scope: { ...scope, visibilityScope: "actor-b:unit-b" },
    }),
  ];
  assert.equal(new Set(keys).size, keys.length);
});

test("callApi encaminha chave de idempotência e host sem alterar seu valor", async () => {
  const previousBaseUrl = process.env.API_BASE_URL;
  const originalFetch = globalThis.fetch;
  let forwardedHeaders = new Headers();
  process.env.API_BASE_URL = "https://api.vigia.test";
  globalThis.fetch = async (_input, init) => {
    forwardedHeaders = new Headers(init?.headers);
    return new Response("{}", { status: 200 });
  };
  try {
    const request = new Request("https://vigia.test/api/recurso", {
      headers: { "x-request-id": "req-1234" },
    });
    await callApi(request, "/v1/recurso", {
      method: "POST",
      headers: { "Idempotency-Key": "operation-123" },
    });
    assert.equal(forwardedHeaders.get("idempotency-key"), "operation-123");
    assert.equal(forwardedHeaders.get("x-request-id"), "req-1234");
    assert.equal(forwardedHeaders.get("x-vigia-origin"), "next-bff");
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBaseUrl === undefined)
      Reflect.deleteProperty(process.env, "API_BASE_URL");
    else process.env.API_BASE_URL = previousBaseUrl;
  }
});

test("erro BFF mantém status/código canônico e oculta código inválido", async () => {
  const request = new Request("https://vigia.test/api/recurso", {
    headers: { "x-request-id": "req-1234" },
  });
  const upstream = new Response(null, {
    headers: { "x-request-id": "api-5678" },
  });
  const headers = apiResponseHeaders(request, upstream);
  const response = bffErrorResponse(
    request,
    409,
    "PERSISTENCE_CHECK_CONFLICT",
    "Conflito de integridade.",
    headers.get("X-API-Request-Id") ?? undefined,
  );
  const body = await response.json();

  assert.equal(response.status, 409);
  assert.equal(response.headers.get("x-request-id"), "req-1234");
  assert.equal(response.headers.get("x-api-request-id"), "api-5678");
  assert.deepEqual(body.error, {
    code: "PERSISTENCE_CHECK_CONFLICT",
    message: "Conflito de integridade.",
    request_id: "api-5678",
  });
});
