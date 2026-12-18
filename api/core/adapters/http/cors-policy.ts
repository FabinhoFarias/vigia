import cors from "cors";
import type { RequestHandler } from "express";

type CorsEnvironment = Partial<
  Pick<NodeJS.ProcessEnv, "CORS_ORIGINS" | "API_ALLOWED_ORIGINS" | "NODE_ENV">
>;

export function createCorsPolicy(
  environment: CorsEnvironment = process.env,
): RequestHandler {
  const allowedOrigins = new Set(
    (
      environment.CORS_ORIGINS ??
      environment.API_ALLOWED_ORIGINS ??
      (environment.NODE_ENV === "production" ? "" : "http://localhost:3000")
    )
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  return cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    allowedHeaders: [
      "Authorization",
      "Content-Type",
      "X-Request-Id",
      "X-Vigia-Origin",
    ],
  });
}
