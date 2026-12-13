import type { Express } from "express";
import type { ModuleDriverModes } from "../../core/domain/module-driver-mode";

export function registerRoutes(app: Express, moduleModes: ModuleDriverModes) {
  app.get("/health", (_request, response) =>
    response.json({ status: "ok", modules: moduleModes }),
  );
}
