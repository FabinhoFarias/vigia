import assert from "node:assert/strict";
import { test } from "node:test";
import type { Express, Request, Response } from "express";
import type { ApiRouteServices } from "../../../http-contracts";
import { registerMunicipalAuthRoutes } from "../../../server/routes/auth.routes";
import type { IdentityPrincipal } from "../../../core/domain/identity/session";

(process.env as Record<string, string | undefined>).NODE_ENV = "test";

const principal: IdentityPrincipal = {
  id: "user-a",
  email: "user@example.test",
  role: "GESTOR",
  municipalityId: "tenant-a",
  credentialMunicipalityId: "tenant-anchor",
  secretariaIds: [],
  unidadeIds: [],
  clientType: "WEB",
  authType: "LOCAL",
  authVersion: 4,
  scopes: [],
};

function setupRoute() {
  const routes = new Map<
    string,
    (request: Request, response: Response) => unknown
  >();
  let receivedPrincipal: IdentityPrincipal | undefined;
  let receivedBody: Record<string, unknown> | undefined;
  let revoked = false;
  let issuedCookie = false;
  let statusCode = 200;
  let responseBody: unknown;
  const identity = {
    updateOwnInstitutionalProfile: async (
      actor: IdentityPrincipal,
      input: Record<string, unknown>,
    ) => {
      receivedPrincipal = actor;
      receivedBody = input;
      return {
        name: String(input.name),
        avatarReference:
          typeof input.avatarReference === "string"
            ? input.avatarReference
            : null,
        session: {
          principal: actor,
          accessToken: "opaque-test-session",
          tokenType: "Bearer" as const,
          expiresIn: 1800,
        },
      };
    },
    revokeAccessToken: async () => {
      revoked = true;
      return true;
    },
  };
  const app = {
    post: () => undefined,
    get: () => undefined,
    patch: (
      path: string,
      handler: (request: Request, response: Response) => unknown,
    ) => {
      routes.set(path, handler);
    },
  } as unknown as Express;
  const context = {
    identity,
    demoUserLogin: async () => undefined,
    loginAttempts: {
      recordFailure: async () => undefined,
      clear: async () => undefined,
      status: async () => ({ allowed: true, retryAfterSeconds: 0 }),
    },
  } as unknown as ApiRouteServices;
  registerMunicipalAuthRoutes(app, context);

  const handler = routes.get("/v1/:municipalityId/auth/profile");
  assert.ok(handler);
  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      responseBody = body;
      return this;
    },
    cookie() {
      issuedCookie = true;
      return this;
    },
    setHeader() {
      return this;
    },
  } as unknown as Response;
  return {
    handler,
    response,
    get statusCode() {
      return statusCode;
    },
    get responseBody() {
      return responseBody;
    },
    get receivedPrincipal() {
      return receivedPrincipal;
    },
    get receivedBody() {
      return receivedBody;
    },
    get revoked() {
      return revoked;
    },
    get issuedCookie() {
      return issuedCookie;
    },
  };
}

test("autoedição usa a identidade da sessão e reemite cookie sem IDs do body", async () => {
  const route = setupRoute();
  const avatarReference = "https://images.example.test/perfil.png";
  await route.handler(
    {
      body: { name: "Nome Atualizado", avatarReference },
      user: principal,
      accessToken: "old-session",
      method: "PATCH",
    } as Request,
    route.response,
  );
  assert.equal(route.statusCode, 200);
  assert.equal(route.receivedPrincipal, principal);
  assert.deepEqual(route.receivedBody, {
    name: "Nome Atualizado",
    avatarReference,
  });
  assert.equal(route.revoked, true);
  assert.equal(route.issuedCookie, true);
  assert.match(JSON.stringify(route.responseBody), /Nome Atualizado/);
  assert.match(JSON.stringify(route.responseBody), /images\.example\.test/);
});

test("autoedição rejeita IDs de usuário enviados pelo cliente", async () => {
  const route = setupRoute();
  await route.handler(
    {
      body: { name: "Nome Atualizado", userId: "other-user" },
      user: principal,
      method: "PATCH",
    } as Request,
    route.response,
  );
  assert.equal(route.statusCode, 400);
  assert.equal(route.receivedPrincipal, undefined);
});
