import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import {
  resolveGlobalRequestLimit,
  resolveMutationRequestLimit,
} from "./rate-limit-policy";

function createLimiter(
  limit: number,
  message: string,
  keyGenerator: (request: Request) => string,
): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator,
    handler: (_request, response) => {
      response.setHeader("Retry-After", "60");
      return response.status(429).json({
        error: { code: "RATE_LIMITED", message },
      });
    },
  });
}

export function createRateLimitMiddleware() {
  const global = createLimiter(
    resolveGlobalRequestLimit(process.env),
    "Muitas solicitações em pouco tempo. Aguarde um instante e tente novamente.",
    (request) =>
      ipKeyGenerator(request.ip || request.socket.remoteAddress || "unknown"),
  );
  const mutationLimiter = createLimiter(
    resolveMutationRequestLimit(process.env),
    "Muitas alterações em pouco tempo. Aguarde um instante e tente novamente.",
    (request) => {
      const actor = request.user;
      return actor
        ? `tenant:${actor.municipalityId}:actor:${actor.id}`
        : `ip:${ipKeyGenerator(request.ip || request.socket.remoteAddress || "unknown")}`;
    },
  );
  const mutations: RequestHandler = (
    request: Request,
    response: Response,
    next: NextFunction,
  ) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method))
      return mutationLimiter(request, response, next);
    return next();
  };
  return { global, mutations };
}
