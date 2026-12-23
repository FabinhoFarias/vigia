import assert from "node:assert/strict";
import { test } from "node:test";
import type { StockRepository } from "../../../modules/estoque/application/stock-repository";

export function stockRepositoryContract(factory: () => StockRepository) {
  test("stock repository scopes product reads by municipality", async () => {
    const repository = factory();
    const products = await repository.listProducts("lagoa-de-itaenga");
    assert.ok(products.length > 0);
    for (const product of products)
      assert.equal(product.municipalityId, "lagoa-de-itaenga");
    await assert.rejects(
      repository.getProduct("recife", products[0]!.id),
      (error) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "PERSISTENCE_TENANT_MISMATCH",
    );
    const product = products[0]!;
    for (const tipo of ["ENTRADA", "SAIDA", "AJUSTE"] as const) {
      const quantity = tipo === "AJUSTE" ? product.saldo : 1;
      assert.ok(
        await repository.recordMovement("lagoa-de-itaenga", "u-4", product, {
          produtoId: product.id,
          tipo,
          quantidade: quantity,
        }),
      );
    }
    await assert.rejects(
      repository.recordMovement("lagoa-de-itaenga", "u-4", product, {
        produtoId: product.id,
        tipo: "SAIDA",
        quantidade: 1_000_000,
      }),
      (error) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "PERSISTENCE_CHECK_CONFLICT",
    );
    assert.equal(
      (await repository.listMovements("recife")).some(
        (movement) => movement.produtoId === product.id,
      ),
      false,
    );
  });
}
