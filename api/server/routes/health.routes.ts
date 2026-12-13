import type { Express } from "express";
import type { ApiRouteServices } from "../../core/adapters/http/module-route-services";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {} = context;

  app.get("/health", (_request, response) => response.json({ status: "ok" }));
}
