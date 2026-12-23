import { rateLimit } from "express-rate-limit";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import {
  resolveGlobalRequestLimit,
  resolveMutationRequestLimit,
} from "./rate-limit-policy";

function createLimiter(limit: number, message: string): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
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
  );
  const mutationLimiter = createLimiter(
    resolveMutationRequestLimit(process.env),
    "Muitas alterações em pouco tempo. Aguarde um instante e tente novamente.",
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
