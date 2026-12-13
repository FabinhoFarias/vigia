import type { ApiRouteServices, RouteUtilities } from "../http-contracts";
import { createIdentityRouteHelpers } from "../core/adapters/http/identity-route-helpers";
import { createTerritoryRouteHelpers } from "../modules/territorios";
import { createFieldRouteHelpers } from "../modules/campo";
import { createReportRouteHelpers, type ApiUseCases } from "../modules/gestao";

export function createApiRouteServices(
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
): ApiRouteServices {
  const {
    properties: propertyQueries,
    identity,
    loginAttempts,
    operationalReports,
    municipalAccess,
    municipalCatalog,
  } = dependencies;
  const catalogData = {
    get usuarios() {
      return municipalCatalog.users();
    },
    get territorios() {
      return municipalCatalog.territories();
    },
    get ciclos() {
      return municipalCatalog.cycles();
    },
    get amostras() {
      return municipalCatalog.samples();
    },
    get estoque() {
      return municipalCatalog.stock();
    },
  };
  const identityHelpers = createIdentityRouteHelpers(
    identity,
    loginAttempts,
    municipalAccess,
  );
  const base = {
    ...dependencies,
    ...utilities,
    ...identityHelpers,
    propertyQueries,
    catalogData,
    planningOperations:
      dependencies.planningOperations ?? dependencies.workflowOperations,
    laboratoryOperations:
      dependencies.laboratoryOperations ?? dependencies.workflowOperations,
    inventoryOperations:
      dependencies.inventoryOperations ?? dependencies.workflowOperations,
    sanitationOperations:
      dependencies.sanitationOperations ?? dependencies.workflowOperations,
  };
  const reports = createReportRouteHelpers(base);
  return {
    ...base,
    ...reports,
    ...createTerritoryRouteHelpers(base),
    ...createFieldRouteHelpers({ ...base, ...reports }),
  };
}
