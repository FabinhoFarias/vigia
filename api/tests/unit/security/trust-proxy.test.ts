import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveTrustedProxyHops } from "../../../server/trust-proxy";

test("trust proxy prioriza quantidade explícita e suporta Caddy em um salto", () => {
  assert.equal(resolveTrustedProxyHops({ TRUST_PROXY: "true" }), 1);
  assert.equal(resolveTrustedProxyHops({ TRUST_PROXY: "false" }), 0);
  assert.equal(resolveTrustedProxyHops({ TRUST_PROXY_HOPS: "2" }), 2);
  assert.equal(resolveTrustedProxyHops({ VERCEL: "1" }), 1);
  assert.equal(resolveTrustedProxyHops({}), 0);
});

test("trust proxy rejeita configurações ambíguas ou inválidas", () => {
  assert.throws(() => resolveTrustedProxyHops({ TRUST_PROXY: "yes" }));
  assert.throws(() => resolveTrustedProxyHops({ TRUST_PROXY_HOPS: "-1" }));
  assert.throws(() => resolveTrustedProxyHops({ TRUST_PROXY_HOPS: "one" }));
});
