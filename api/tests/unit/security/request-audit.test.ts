import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  apiRequestOrigin,
  auditTenantScopeDenied,
  formatApiV1Log,
} from "@/api/core/adapters/http/request-audit";

describe("logs HTTP correlacionados da API", () => {
  test("reconhece a origem Next BFF e usa client como fallback", () => {
    assert.equal(
      apiRequestOrigin({
        method: "GET",
        header: (name) => (name === "x-vigia-origin" ? "next-bff" : undefined),
      }),
      "next-bff",
    );
    assert.equal(apiRequestOrigin({ method: "GET" }), "client");
    assert.equal(
      apiRequestOrigin({
        method: "GET",
        header: (name) =>
          name === "x-vigia-origin" ? "unknown-proxy" : undefined,
      }),
      "client",
    );
  });

  test("formata a linha V1 com rota normalizada, origem e request ID", () => {
    assert.equal(
      formatApiV1Log({
        origin: "next-bff",
        requestId: "a1b2c3d4",
        method: "GET",
        route: "/v1/:municipalityId/imoveis/:id",
        status: 200,
        durationMs: 4,
        role: "GESTOR",
        municipalityId: "lagoa-de-itaenga",
      }),
      "[API:V1] [origem=next-bff] [req=a1b2c3d4] GET /v1/:municipalityId/imoveis/:id → 200 · 4ms · GESTOR · lagoa-de-itaenga",
    );
  });

  test("audita mismatch municipal sem registrar o tenant solicitado", () => {
    const previousNodeEnv = process.env.NODE_ENV;
    const originalInfo = console.info;
    const output: string[] = [];
    Reflect.set(process.env, "NODE_ENV", "production");
    console.info = (message?: unknown) => output.push(String(message));
    try {
      auditTenantScopeDenied(
        {
          method: "GET",
          header: (name) =>
            name === "x-request-id" ? "tenant-test-1" : undefined,
          user: {
            id: "actor-1",
            role: "GESTOR",
            municipalityId: "lagoa-de-itaenga",
          },
        },
        "municipality_mismatch",
      );
    } finally {
      console.info = originalInfo;
      if (previousNodeEnv === undefined)
        Reflect.deleteProperty(process.env, "NODE_ENV");
      else Reflect.set(process.env, "NODE_ENV", previousNodeEnv);
    }
    assert.equal(output.length, 1);
    assert.match(output[0]!, /api_tenant_scope_denied/);
    assert.match(output[0]!, /lagoa-de-itaenga/);
    assert.doesNotMatch(output[0]!, /recife/);
    assert.doesNotMatch(output[0]!, /token|secret|password/i);
  });
});
