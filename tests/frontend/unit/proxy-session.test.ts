import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

function tokenWithExpiration(exp: number) {
  const payload = Buffer.from(JSON.stringify({ exp })).toString("base64url");
  return `header.${payload}.signature`;
}

test("redireciona atividades do ciclo sem sessão antes de renderizar a página", () => {
  const request = new NextRequest(
    "http://localhost:3000/atividades-do-ciclo?ciclo=ciclo-teste",
  );
  const response = proxy(request);
  const location = new URL(response.headers.get("location")!);
  assert.equal(location.pathname, "/login");
  assert.equal(
    location.searchParams.get("redirect"),
    "/atividades-do-ciclo?ciclo=ciclo-teste",
  );
  assert.equal(location.searchParams.get("sessao"), "necessaria");
  assert.equal(
    response.headers.get("cache-control"),
    "private, no-store, max-age=0",
  );
});

test("deixa a API decidir se um token presente ainda é válido", () => {
  const expired = tokenWithExpiration(Math.floor(Date.now() / 1000) - 60);
  const request = new NextRequest("http://localhost:3000/atividades-do-ciclo", {
    headers: { cookie: `vigia_access_token=${expired}` },
  });
  const response = proxy(request);
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.headers.get("set-cookie"), null);
});

test("permite que uma rota protegida valide uma sessão presente com a API", () => {
  const valid = tokenWithExpiration(Math.floor(Date.now() / 1000) + 300);
  const request = new NextRequest("http://localhost:3000/atividades-do-ciclo", {
    headers: { cookie: `vigia_access_token=${valid}` },
  });
  const response = proxy(request);
  assert.equal(response.headers.get("location"), null);
});
