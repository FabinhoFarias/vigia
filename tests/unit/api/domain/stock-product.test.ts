import assert from "node:assert/strict";
import test from "node:test";
import { StockProduct } from "../../../../api/backend/domain/inventory/stock-product";
import { DomainError } from "../../../../api/backend/domain/shared/domain-error";

const product = () =>
  StockProduct.rehydrate({
    id: "produto-1",
    municipalityId: "prefeitura-a",
    nome: "Larvicida demonstrativo",
    saldo: 10,
    unidade: "litro",
  });

test("produto aplica entradas, saídas e ajustes mantendo saldo", () => {
  const stock = product();
  assert.equal(stock.move("ENTRADA", 5).nextBalance, 15);
  assert.equal(stock.move("SAIDA", 3).nextBalance, 12);
  const adjustment = stock.move("AJUSTE", 8);
  assert.equal(adjustment.quantity, -4);
  assert.equal(stock.toRecord().saldo, 8);
  assert.equal(stock.move("AJUSTE", 0).nextBalance, 0);
});

test("produto impede quantidades inválidas e saldo negativo", () => {
  const stock = product();
  assert.throws(
    () => stock.move("SAIDA", 11),
    (error) =>
      error instanceof DomainError &&
      error.code === "STOCK_INSUFFICIENT_BALANCE",
  );
  assert.throws(() => stock.move("ENTRADA", 0), DomainError);
  assert.throws(() => stock.move("OUTRO" as never, 1), DomainError);
  assert.throws(
    () =>
      StockProduct.rehydrate({
        id: "p",
        municipalityId: "m",
        nome: "x",
        saldo: -1,
        unidade: "l",
      }),
    DomainError,
  );
});
