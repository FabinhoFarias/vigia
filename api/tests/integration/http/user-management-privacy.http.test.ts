import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";

const mutableEnv = process.env as Record<string, string | undefined>;
mutableEnv.NODE_ENV = "test";
process.env.API_JWT_SECRET = "offline-test-signing-key-not-for-deployment";
process.env.SENHA_DEMO = "offline-test-password";

let api: FastifyInstance;
let tenantId: string;
let token: string;

before(async () => {
  const [{ buildApp }, { createMockApiDependencies }] = await Promise.all([
    import("@/api/server/fastify-app"),
    import("@/api/hosts/api-dependencies"),
  ]);
  api = await buildApp(createMockApiDependencies());
  const response = await api.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: {
      email: "admin@vigia.local",
      password: "offline-test-password",
      role: "ADMIN",
    },
  });
  assert.equal(response.statusCode, 200);
  const cookie = response.headers["set-cookie"];
  const cookieValue = Array.isArray(cookie) ? cookie[0] : cookie;
  const match = cookieValue?.match(/(?:^|;\s*)vigia_access_token=([^;]+)/);
  assert.ok(match?.[1]);
  token = decodeURIComponent(match[1]);
  const payload = token.split(".")[1];
  assert.ok(payload);
  tenantId = (
    JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      municipalityId: string;
    }
  ).municipalityId;
});

after(async () => {
  if (api) await api.close();
});

test("erro de política MFA não devolve CPF, JWT, segredo ou URL de banco", async () => {
  const sensitiveFixture = "529.982.247-25";
  const response = await api.inject({
    method: "POST",
    url: `/v1/${encodeURIComponent(tenantId)}/usuarios`,
    headers: { authorization: `Bearer ${token}` },
    payload: {
      name: "Usuário de teste offline",
      email: "mfa-policy@example.test",
      role: "GESTOR",
      unitId: "unidade-offline",
      cpf: sensitiveFixture,
      mfaRequired: true,
    },
  });
  assert.equal(response.statusCode, 409);
  const serialized = response.body.toLowerCase();
  assert.equal(serialized.includes(sensitiveFixture), false);
  assert.equal(serialized.includes(token.toLowerCase()), false);
  assert.doesNotMatch(
    serialized,
    /postgres(?:ql)?:\/\/|password|secret|authorization/,
  );
});

test("uma sessão não consegue mutar usuário por outra prefeitura", async () => {
  const otherTenant = tenantId === "recife" ? "lagoa-de-itaenga" : "recife";
  const response = await api.inject({
    method: "PATCH",
    url: `/v1/${otherTenant}/usuarios/user-offline/status`,
    headers: { authorization: `Bearer ${token}` },
    payload: { status: "INATIVO" },
  });
  assert.ok([403, 404].includes(response.statusCode));
  assert.doesNotMatch(
    response.body.toLowerCase(),
    /postgres(?:ql)?:\/\/|password|secret/,
  );
});
