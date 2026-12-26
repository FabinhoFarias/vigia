import cors from "cors";
import type { RequestHandler } from "express";

type CorsEnvironment = { NODE_ENV?: string };

export function createCorsPolicy(
  environment: CorsEnvironment = process.env,
): RequestHandler {
  const allowedOrigins = new Set(
    environment.NODE_ENV === "production"
      ? []
      : ["http://localhost:3000", "http://localhost:3001"],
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
