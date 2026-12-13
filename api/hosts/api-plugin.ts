import type { ApiUseCases } from "../modules/gestao/application/api-use-cases";

/**
 * Plugin de infraestrutura: entrega adapters que implementam os contratos da
 * aplicação. O plugin não recebe Express nem conhece handlers HTTP.
 */
export interface ApiPlugin {
  readonly name: string;
  createDependencies(): Partial<ApiUseCases>;
}

/**
 * Compõe a aplicação a partir de plugins substituíveis. Plugins posteriores
 * podem substituir capacidades anteriores, por exemplo mock por PostgreSQL.
 */
export function composeApiDependencies(
  plugins: readonly ApiPlugin[],
  overrides: Partial<ApiUseCases> = {},
): ApiUseCases {
  const dependencies: Partial<ApiUseCases> = {};
  for (const plugin of plugins) {
    Object.assign(dependencies, plugin.createDependencies());
  }
  Object.assign(dependencies, overrides);

  const required: Array<keyof ApiUseCases> = [
    "properties",
    "identity",
    "loginAttempts",
    "operationalReports",
    "resolveReportPeriod",
    "municipalAccess",
    "municipalCatalog",
    "aceOperations",
    "workflowOperations",
  ];
  const missing = required.filter((key) => dependencies[key] === undefined);
  if (missing.length > 0) {
    throw new Error(
      `Plugins da API não forneceram dependências obrigatórias: ${missing.join(", ")}`,
    );
  }
  return dependencies as ApiUseCases;
}
