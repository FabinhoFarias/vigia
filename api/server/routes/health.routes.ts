import type { Express } from "express";
import type { ApiRouteContext } from "./route-context";

export function registerRoutes(app: Express, context: ApiRouteContext) {
  const {} = context;

  app.get("/health", (_request, response) => response.json({ status: "ok" }));
}
