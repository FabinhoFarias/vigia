import type * as crypto from "node:crypto";
import type { z } from "zod";
import type { summarizeVisitForms } from "../../../backend/domain/reporting/visit-form-summary";
import type { requirePermission } from "./security";
import type { validateBody } from "./request-context";
import type * as requestSchemas from "./request-schemas";

export type RouteUtilities = {
  crypto: typeof crypto;
  z: typeof z;
  summarizeVisitForms: typeof summarizeVisitForms;
  requirePermission: typeof requirePermission;
  validateBody: typeof validateBody;
} & typeof requestSchemas;
