import assert from "node:assert/strict";
import { test } from "node:test";
import { identityProviderDiagnosticCode } from "../../../core/adapters/http/identity-route-helpers";

test("classifica falhas TLS sem retornar a mensagem original", () => {
  const error = Object.assign(new Error("credential-bearing URL omitted"), {
    cause: Object.assign(new Error("certificate details"), {
      code: "SELF_SIGNED_CERT_IN_CHAIN",
    }),
  });

  assert.equal(
    identityProviderDiagnosticCode(error),
    "IDENTITY_DATABASE_TLS_CERTIFICATE",
  );
});

test("classifica permissão RLS, schema e autenticação do banco", () => {
  assert.equal(
    identityProviderDiagnosticCode({ sqlState: "42501" }),
    "IDENTITY_DATABASE_RLS_PERMISSION",
  );
  assert.equal(
    identityProviderDiagnosticCode({ code: "42P01" }),
    "IDENTITY_DATABASE_SCHEMA_MISMATCH",
  );
  assert.equal(
    identityProviderDiagnosticCode({ code: "28P01" }),
    "IDENTITY_DATABASE_AUTHENTICATION_FAILED",
  );
});

test("classifica indisponibilidade de conexão sem expor detalhes", () => {
  assert.equal(
    identityProviderDiagnosticCode({ code: "ETIMEDOUT", host: "private" }),
    "IDENTITY_DATABASE_CONNECTION_FAILED",
  );
});
