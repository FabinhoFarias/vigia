import assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveGlobalRequestLimit,
  resolveMutationRequestLimit,
  shouldSkipLoginRateLimit,
} from "../../../server/rate-limit-policy";

test("rate limit local E2E é amplo apenas fora de produção", () => {
  assert.equal(resolveGlobalRequestLimit({ NODE_ENV: "development" }), 120);
  assert.equal(
    resolveGlobalRequestLimit({
      NODE_ENV: "development",
      E2E_LOCAL_TESTS: "true",
    }),
    10_000,
  );
  assert.equal(
    resolveGlobalRequestLimit({
      NODE_ENV: "production",
      E2E_LOCAL_TESTS: "true",
    }),
    120,
  );
  assert.equal(
    shouldSkipLoginRateLimit({
      NODE_ENV: "production",
      E2E_LOCAL_TESTS: "true",
    }),
    false,
  );
});

test("limites configuráveis validam valores positivos e têm padrão de mutação menor", () => {
  assert.equal(resolveGlobalRequestLimit({ NODE_ENV: "production" }), 120);
  assert.equal(resolveMutationRequestLimit({ NODE_ENV: "production" }), 30);
  assert.equal(
    resolveGlobalRequestLimit({
      NODE_ENV: "production",
      API_GLOBAL_RATE_LIMIT_PER_MINUTE: "75",
    }),
    75,
  );
  assert.throws(
    () =>
      resolveMutationRequestLimit({
        NODE_ENV: "production",
        API_MUTATION_RATE_LIMIT_PER_MINUTE: "0",
      }),
    /inteiro positivo/,
  );
});
