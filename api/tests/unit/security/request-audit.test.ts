import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  apiRequestOrigin,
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
});
