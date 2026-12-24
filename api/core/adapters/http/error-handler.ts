import type { NextFunction, Request, Response } from "express";
import { DomainError } from "../../../core/domain/domain-error";

type PersistenceErrorLike = Error & {
  code: string;
  statusCode: number;
};

function isPersistenceError(error: unknown): error is PersistenceErrorLike {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as Partial<PersistenceErrorLike>;
  return (
    candidate.name === "PersistenceConstraintError" &&
    typeof candidate.code === "string" &&
    typeof candidate.statusCode === "number"
  );
}

const statusByDomainCode: Record<string, number> = {
  CROSS_MUNICIPALITY_ASSIGNMENT: 403,
  CROSS_SECRETARIAT_ASSIGNMENT: 403,
  CROSS_UNIT_ASSIGNMENT: 403,
  CYCLE_CLOSED: 409,
  STOCK_INSUFFICIENT_BALANCE: 409,
  ID_REQUIRED: 400,
};

function domainStatus(error: DomainError) {
  if (statusByDomainCode[error.code]) return statusByDomainCode[error.code];
  if (error.code.endsWith("_NOT_FOUND")) return 404;
  if (error.code.endsWith("_CONFLICT")) return 409;
  if (error.code.endsWith("_REQUIRED") || error.code.endsWith("_INVALID"))
    return 422;
  return 422;
}

function statusCodeOf(error: unknown): number {
  if (error instanceof DomainError) return domainStatus(error);
  if (isPersistenceError(error)) return error.statusCode;
  if (typeof error !== "object" || error === null) return 500;
  const candidate = error as { status?: unknown; statusCode?: unknown };
  const status = Number(candidate.statusCode ?? candidate.status);
  return [400, 401, 403, 404, 409, 413, 422, 429, 500, 503].includes(status)
    ? status
    : 500;
}

function codeOf(error: unknown, status: number) {
  if (error instanceof DomainError) return error.code;
  if (isPersistenceError(error)) return error.code;
  if (typeof error === "object" && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z0-9_]{2,80}$/.test(code)) return code;
  }
  return (
    {
      400: "BAD_REQUEST",
      401: "UNAUTHENTICATED",
      403: "FORBIDDEN",
      404: "NOT_FOUND",
      409: "CONFLICT",
      413: "PAYLOAD_TOO_LARGE",
      422: "UNPROCESSABLE",
      429: "RATE_LIMITED",
      503: "SERVICE_UNAVAILABLE",
    }[status] ?? "INTERNAL_ERROR"
  );
}

function messageOf(error: unknown, status: number) {
  if (error instanceof DomainError && error.message) return error.message;
  if (isPersistenceError(error)) {
    if (error.code === "PERSISTENCE_TENANT_REQUIRED")
      return "O escopo da prefeitura é obrigatório para esta operação.";
    if (error.code === "PERSISTENCE_TENANT_MISMATCH")
      return "A operação não pode acessar dados fora do escopo da prefeitura.";
    if (error.code === "PERSISTENCE_FK_CONFLICT")
      return "Uma referência informada não existe ou não está disponível neste escopo.";
    if (error.code === "PERSISTENCE_UNIQUE_CONFLICT")
      return "Já existe um registro com esses identificadores.";
    if (error.code === "PERSISTENCE_CHECK_CONFLICT")
      return "Os dados não atendem às regras de integridade da operação.";
    if (error.code === "PERSISTENCE_NOT_FOUND")
      return "O registro solicitado não foi encontrado.";
    if (error.code === "PERSISTENCE_UNAVAILABLE")
      return "O serviço de persistência está temporariamente indisponível.";
    return "A operação conflita com registros vinculados.";
  }
  if (status === 400)
    return "O corpo da solicitação está inválido. Confira os dados enviados e tente novamente.";
  if (status === 401) return "Autenticação necessária para esta operação.";
  if (status === 403) return "Você não tem permissão para esta operação.";
  if (status === 404) return "O recurso solicitado não foi encontrado.";
  if (status === 409)
    return "A operação conflita com o estado atual dos dados.";
  if (status === 413)
    return "O corpo da solicitação ultrapassa o tamanho permitido.";
  if (status === 422)
    return "Os dados enviados não atendem às regras desta operação.";
  if (status === 429)
    return "Muitas solicitações em pouco tempo. Aguarde e tente novamente.";
  if (status === 503) return "O serviço está temporariamente indisponível.";
  return "Ocorreu um erro interno ao processar a solicitação.";
}

/** Conversor global de erros de domínio, persistência e infraestrutura para HTTP. */
export function apiErrorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
) {
  void _next;
  const status = statusCodeOf(error);
  return response.status(status).json({
    error: {
      code: codeOf(error, status),
      message: messageOf(error, status),
    },
  });
}
