import assert from "node:assert/strict";
import { test } from "node:test";

Reflect.set(process.env, "NODE_ENV", "test");
process.env.SENHA_DEMO = "vigia123";
process.env.API_JWT_SECRET = "test-secret-vigia-plus-32-characters-long";

test("Express protege a rota municipal e os stores de duas composições são isolados", async () => {
  const [{ createApi }, { createInMemoryDependencies }] = await Promise.all([
    import("../../../server/app"),
    import("../../../backend/composition/api-dependencies"),
  ]);
  const primeira = createInMemoryDependencies();
  const segunda = createInMemoryDependencies();
  const operationUuid = "isolamento-visita-0001";
  const created = primeira.aceOperations.createVisit(
    {
      imovelId: "property-1",
      cicloId: "ciclo-2026-6",
      acesso: "REALIZADO",
      dataAtividade: "2026-11-18",
    },
    "u-4",
    "lagoa-de-itaenga",
    operationUuid,
  );
  assert.equal(created.outcome, "created");
  assert.equal(
    segunda.aceOperations
      .visits({ municipalityId: "lagoa-de-itaenga" })
      .some((row) => row.operationUuid === operationUuid),
    false,
  );

  const app = createApi(primeira);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const response = await fetch(
      `http://127.0.0.1:${address.port}/v1/lagoa-de-itaenga/imoveis`,
    );
    assert.equal(response.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
