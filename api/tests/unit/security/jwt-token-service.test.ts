import assert from "node:assert/strict";
import { test } from "node:test";
import { JwtTokenService } from "../../../core/adapters/mock/jwt-token-service";

test("segredo JWT ausente é aceito somente em teste ou demo local explícita", () => {
  const oldEnv = process.env.NODE_ENV;
  const oldDemo = process.env.API_DEMO_MODE;
  const oldSecret = process.env.API_JWT_SECRET;
  try {
    Reflect.set(process.env, "NODE_ENV", "development");
    process.env.API_DEMO_MODE = "false";
    delete process.env.API_JWT_SECRET;
    assert.throws(
      () => new JwtTokenService(),
      /API_JWT_SECRET deve estar configurada/,
    );

    process.env.API_DEMO_MODE = "true";
    assert.doesNotThrow(() => new JwtTokenService());

    Reflect.set(process.env, "NODE_ENV", "production");
    assert.throws(
      () => new JwtTokenService(),
      /API_JWT_SECRET deve estar configurada/,
    );
    process.env.API_JWT_SECRET = "short";
    assert.throws(() => new JwtTokenService(), /pelo menos 32 bytes/);
  } finally {
    if (oldEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", oldEnv);
    if (oldDemo === undefined) delete process.env.API_DEMO_MODE;
    else process.env.API_DEMO_MODE = oldDemo;
    if (oldSecret === undefined) delete process.env.API_JWT_SECRET;
    else process.env.API_JWT_SECRET = oldSecret;
  }
});
