import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeInstitutionalEmailLookupHash,
  decryptInstitutionalEmail,
  encryptInstitutionalEmail,
} from "../../../core/adapters/security/field-cipher";
import { auditIdentityEvent } from "../../../core/adapters/http/request-audit";

const mutableEnv = process.env as Record<string, string | undefined>;
mutableEnv.NODE_ENV = "test";

test("CPF de usuário fica cifrado e o índice cego não contém o valor", () => {
  const cpfFixture = "52998224725";
  const scope = "global-institutional-user";
  const ciphertext = encryptInstitutionalEmail(cpfFixture, scope);
  const blindIndex = computeInstitutionalEmailLookupHash(cpfFixture, scope);

  assert.notEqual(ciphertext, cpfFixture);
  assert.equal(ciphertext.includes(cpfFixture), false);
  assert.equal(blindIndex.includes(cpfFixture), false);
  assert.equal(decryptInstitutionalEmail(ciphertext, scope), cpfFixture);
});

test("auditoria de autenticação não serializa CPF, token ou credencial", () => {
  const previousNodeEnv = mutableEnv.NODE_ENV;
  const previousInfo = console.info;
  const lines: string[] = [];
  try {
    mutableEnv.NODE_ENV = "production";
    console.info = (...args: unknown[]) => lines.push(String(args[0]));
    auditIdentityEvent(
      { method: "POST", header: () => "request-test-123" },
      "identity_login_failed",
      {
        outcome: "denied",
        clientType: "WEB",
        reason: "invalid_credentials",
        httpStatus: 401,
      },
    );
  } finally {
    console.info = previousInfo;
    if (previousNodeEnv === undefined) delete mutableEnv.NODE_ENV;
    else mutableEnv.NODE_ENV = previousNodeEnv;
  }

  assert.equal(lines.length, 1);
  const serialized = lines[0]!;
  assert.doesNotMatch(
    serialized,
    /cpf|password|token|authorization|database_url|postgres(?:ql)?:\/\//i,
  );
});
