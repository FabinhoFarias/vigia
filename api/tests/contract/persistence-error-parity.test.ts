import assert from "node:assert/strict";
import test from "node:test";
import type { NextFunction, Request, Response } from "express";
import { PersistenceConstraintError } from "../../database/mock/relational-memory-database";
import {
  PrismaPersistenceError,
  translatePrismaError,
} from "../../database/prisma/prisma-errors";
import {
  persistenceErrorCodes,
  type PersistenceErrorCode,
} from "../../core/domain/persistence-error";
import { apiErrorHandler } from "../../core/adapters/http/error-handler";

const statusByCode: Record<PersistenceErrorCode, number> = {
  PERSISTENCE_TENANT_REQUIRED: 400,
  PERSISTENCE_UNIQUE_CONFLICT: 409,
  PERSISTENCE_FK_CONFLICT: 409,
  PERSISTENCE_NOT_FOUND: 404,
  PERSISTENCE_TENANT_MISMATCH: 409,
  PERSISTENCE_CHECK_CONFLICT: 409,
  PERSISTENCE_UNAVAILABLE: 503,
};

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
  return { result, response };
}

test("mock e Prisma compartilham códigos, HTTP e envelope de persistência", () => {
  for (const code of persistenceErrorCodes) {
    const statusCode = statusByCode[code];
    const mockError = new PersistenceConstraintError(
      "detalhe de armazenamento que não deve ser exposto",
      code,
      statusCode as 400 | 404 | 409 | 503,
    );
    const prismaError = new PrismaPersistenceError(
      "detalhe de armazenamento que não deve ser exposto",
      code,
      statusCode as 400 | 404 | 409 | 503,
    );

    for (const error of [mockError, prismaError]) {
      const { result, response } = responseRecorder();
      apiErrorHandler(
        error,
        {} as Request,
        response,
        (() => undefined) as NextFunction,
      );
      assert.equal(result.status, statusCode, code);
      assert.deepEqual(result.body, {
        error: {
          code,
          message:
            code === "PERSISTENCE_UNAVAILABLE"
              ? "O serviço de persistência está temporariamente indisponível."
              : code === "PERSISTENCE_TENANT_REQUIRED"
                ? "O escopo da prefeitura é obrigatório para esta operação."
                : code === "PERSISTENCE_UNIQUE_CONFLICT"
                  ? "Já existe um registro com esses identificadores."
                  : code === "PERSISTENCE_FK_CONFLICT"
                    ? "Uma referência informada não existe ou não está disponível neste escopo."
                    : code === "PERSISTENCE_NOT_FOUND"
                      ? "O registro solicitado não foi encontrado."
                      : code === "PERSISTENCE_TENANT_MISMATCH"
                        ? "A operação não pode acessar dados fora do escopo da prefeitura."
                        : "Os dados não atendem às regras de integridade da operação.",
        },
      });
    }
  }
});

test("erros Prisma comuns são traduzidos para o contrato canônico", () => {
  const cases: Array<[string, PersistenceErrorCode]> = [
    ["P2002", "PERSISTENCE_UNIQUE_CONFLICT"],
    ["23503", "PERSISTENCE_FK_CONFLICT"],
    ["P2025", "PERSISTENCE_NOT_FOUND"],
    ["42501", "PERSISTENCE_TENANT_MISMATCH"],
    ["23514", "PERSISTENCE_CHECK_CONFLICT"],
    ["P1001", "PERSISTENCE_UNAVAILABLE"],
  ];
  for (const [prismaCode, expectedCode] of cases) {
    const translated = translatePrismaError(
      Object.assign(new Error("database detail"), { code: prismaCode }),
    );
    assert.ok(translated instanceof PrismaPersistenceError);
    assert.equal(translated.code, expectedCode);
    assert.equal(translated.statusCode, statusByCode[expectedCode]);
  }
});
