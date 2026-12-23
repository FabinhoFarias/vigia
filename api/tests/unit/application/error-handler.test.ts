import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { NextFunction, Request, Response } from "express";
import { DomainError } from "../../../core/domain/domain-error";
import { apiErrorHandler } from "../../../core/adapters/http/error-handler";

function responseRecorder() {
  const result: { status?: number; body?: unknown } = {};
  const response = {
    status(status: number) {
      result.status = status;
      return this;
    },
    json(body: unknown) {
      result.body = body;
      return this;
    },
  } as unknown as Response;
  return { response, result };
}

describe("mapeamento global de erros HTTP", () => {
  test("converte erro de regra para 422 e preserva código e mensagem", () => {
    const { response, result } = responseRecorder();
    apiErrorHandler(
      new DomainError("Período inválido.", "CYCLE_PERIOD_INVALID"),
      {} as Request,
      response,
      (() => undefined) as NextFunction,
    );
    assert.equal(result.status, 422);
    assert.deepEqual(result.body, {
      error: { code: "CYCLE_PERIOD_INVALID", message: "Período inválido." },
    });
  });

  test("converte conflito de persistência sem expor erro desconhecido", () => {
    const { response, result } = responseRecorder();
    const persistenceError = Object.assign(new Error("Unique conflict"), {
      name: "PersistenceConstraintError",
      code: "PERSISTENCE_UNIQUE_CONFLICT",
      statusCode: 409,
    });
    apiErrorHandler(
      persistenceError,
      {} as Request,
      response,
      (() => undefined) as NextFunction,
    );
    assert.equal(result.status, 409);
    assert.deepEqual(result.body, {
      error: {
        code: "PERSISTENCE_UNIQUE_CONFLICT",
        message: "Já existe um registro com esses identificadores.",
      },
    });
  });

  test("oculta mensagem de erro interno inesperado", () => {
    const { response, result } = responseRecorder();
    apiErrorHandler(
      new Error("detalhe privado"),
      {} as Request,
      response,
      (() => undefined) as NextFunction,
    );
    assert.equal(result.status, 500);
    assert.deepEqual(result.body, {
      error: {
        code: "INTERNAL_ERROR",
        message: "Ocorreu um erro interno ao processar a solicitação.",
      },
    });
  });
});
