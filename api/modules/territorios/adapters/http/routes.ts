import type { Express } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import { registerTerritoriesRoutes } from "./territories.routes";
import { registerPropertiesRoutes } from "./properties.routes";
import { registerLocationEventsRoutes } from "./location-events.routes";

/** Agrega os registradores HTTP territoriais por sub-recurso. */
export function registerRoutes(app: Express, context: ApiRouteServices) {
  registerTerritoriesRoutes(app, context);
  registerPropertiesRoutes(app, context);
  registerLocationEventsRoutes(app, context);
}
