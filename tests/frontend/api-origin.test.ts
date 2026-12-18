import assert from "node:assert/strict";
import { test } from "node:test";
import { apiOrigin } from "@/app/api/api-origin";

test("API_BASE_URL é obrigatória e deve ser HTTPS em produção", () => {
  const previousBaseUrl = process.env.API_BASE_URL;
  const previousNodeEnv = process.env.NODE_ENV;
  try {
    Reflect.set(process.env, "NODE_ENV", "production");
    delete process.env.API_BASE_URL;
    assert.throws(() => apiOrigin(), /API_BASE_URL/);
    process.env.API_BASE_URL = "http://api.example.test";
    assert.throws(() => apiOrigin(), /HTTPS/);
    process.env.API_BASE_URL = "https://api.example.test";
    assert.equal(apiOrigin(), "https://api.example.test");
    process.env.API_BASE_URL = "https://user:password@api.example.test";
    assert.throws(() => apiOrigin(), /somente a origem/);
  } finally {
    if (previousBaseUrl === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = previousBaseUrl;
    if (previousNodeEnv === undefined)
      Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previousNodeEnv);
  }
});
