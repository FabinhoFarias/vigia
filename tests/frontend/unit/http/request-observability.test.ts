import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  apiRequestHeaders,
  sessionTokenFromCookie,
} from "@/app/api/bff-client";
import {
  classifyFrontendRequest,
  resolveShortRequestId,
  safeFrontendRequestTarget,
  shouldSkipFrontendLog,
} from "@/app/shared/http/request-observability";

describe("classificação e correlação de requisições do frontend", () => {
  test("classifica BFF, Server Action, RSC e navegação de página", () => {
    assert.equal(
      classifyFrontendRequest({ pathname: "/api/auth/login" }),
      "BFF",
    );
    assert.equal(
      classifyFrontendRequest({
        pathname: "/visitas/property-377",
        hasNextAction: true,
      }),
      "ACTION",
    );
    assert.equal(
      classifyFrontendRequest({
        pathname: "/painel",
        searchParams: new URLSearchParams("_rsc=abc"),
      }),
      "RSC",
    );
    assert.equal(
      classifyFrontendRequest({ pathname: "/painel", rscHeader: "1" }),
      "RSC",
    );
    assert.equal(classifyFrontendRequest({ pathname: "/painel" }), "PAGE");
  });

  test("gera IDs curtos, preserva IDs válidos e oculta parâmetros sensíveis", () => {
    assert.equal(resolveShortRequestId("a1b2c3d4"), "a1b2c3d4");
    assert.match(resolveShortRequestId("id-invalido"), /^[a-f0-9]{8}$/);
    assert.equal(
      safeFrontendRequestTarget(
        new URL(
          "https://vigia.local/visitas/property-377?ciclo=2026-6&cpf=12345678900",
        ),
      ),
      "/visitas/property-377?ciclo=2026-6&cpf=%5Bredacted%5D",
    );
    assert.equal(shouldSkipFrontendLog("/_next/static/chunk.js"), true);
    assert.equal(shouldSkipFrontendLog("/icons/logo.svg"), true);
    assert.equal(shouldSkipFrontendLog("/visitas/property-377"), false);
    assert.equal(shouldSkipFrontendLog("/api/catalogo.json"), false);
    assert.equal(shouldSkipFrontendLog("/robots.txt"), true);
  });

  test("BFF propaga ID da requisição e identifica a origem Next", () => {
    const request = new Request("https://vigia.local/api/auth/login", {
      method: "POST",
      headers: {
        "x-request-id": "a1b2c3d4",
        cookie: "session=demo",
      },
    });
    const headers = apiRequestHeaders(request, true);
    assert.equal(headers.get("x-request-id"), "a1b2c3d4");
    assert.equal(headers.get("x-vigia-origin"), "next-bff");
    assert.equal(headers.get("cookie"), "session=demo");
    assert.equal(headers.get("content-type"), "application/json");
  });

  test("BFF extrai a sessão HttpOnly para a troca obrigatória de senha", () => {
    assert.equal(
      sessionTokenFromCookie(
        "theme=light; vigia_access_token=header.payload.signature",
      ),
      "header.payload.signature",
    );
    assert.equal(
      sessionTokenFromCookie("vigia_access_token=encoded%2Etoken"),
      "encoded.token",
    );
    assert.equal(sessionTokenFromCookie("theme=light"), null);
    assert.equal(sessionTokenFromCookie("vigia_access_token=%E0%A4%A"), null);
  });
});
