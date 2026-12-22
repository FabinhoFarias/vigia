/** Papéis e permissões são conceitos do domínio, independentes de HTTP/JWT. */
export type ApiRole =
  | "ADMIN"
  | "GESTOR"
  | "AGENTE_CAMPO"
  | "LABORATORISTA"
  | "DIGITADOR"
  | "EPIDEMIOLOGISTA"
  | "PROFISSIONAL_APS"
  | "INTEGRATION";

export type ApiPermission =
  | "users:read"
  | "users:manage"
  | "territory:read"
  | "territory:manage"
  | "visits:read"
  | "visits:write"
  | "laboratory:read"
  | "laboratory:write"
  | "reports:read"
  | "reports:export"
  | "stock:read"
  | "stock:manage"
  | "planning:read"
  | "planning:manage"
  | "maps:read"
  | "prioritization:read"
  | "diagnosis:read"
  | "tasks:read"
  | "tasks:manage"
  | "tasks:execute"
  | "tasks:review";

export const permissions: Readonly<Record<ApiRole, readonly ApiPermission[]>> =
  {
    ADMIN: [
      "users:read",
      "users:manage",
      "territory:read",
      "territory:manage",
      "visits:read",
      "visits:write",
      "laboratory:read",
      "laboratory:write",
      "reports:read",
      "reports:export",
      "stock:read",
      "stock:manage",
      "planning:read",
      "planning:manage",
      "maps:read",
      "prioritization:read",
      "diagnosis:read",
      "tasks:read",
      "tasks:manage",
      "tasks:execute",
      "tasks:review",
    ],
    GESTOR: [
      "users:read",
      "territory:read",
      "territory:manage",
      "visits:read",
      "laboratory:read",
      "reports:read",
      "reports:export",
      "stock:read",
      "stock:manage",
      "planning:read",
      "planning:manage",
      "maps:read",
      "prioritization:read",
      "diagnosis:read",
      "tasks:read",
      "tasks:manage",
      "tasks:review",
    ],
    AGENTE_CAMPO: [
      "territory:read",
      "visits:read",
      "visits:write",
      "reports:read",
      "planning:read",
      "maps:read",
      "tasks:read",
      "tasks:execute",
    ],
    LABORATORISTA: [
      "territory:read",
      "laboratory:read",
      "laboratory:write",
      "reports:export",
      "tasks:read",
    ],
    DIGITADOR: [
      "territory:read",
      "visits:read",
      "visits:write",
      "planning:read",
      "reports:read",
      "reports:export",
      "tasks:read",
    ],
    EPIDEMIOLOGISTA: [
      "territory:read",
      "reports:read",
      "reports:export",
      "maps:read",
      "prioritization:read",
      "diagnosis:read",
      "tasks:read",
    ],
    PROFISSIONAL_APS: [
      "territory:read",
      "visits:read",
      "reports:read",
      "diagnosis:read",
      "tasks:read",
    ],
    INTEGRATION: [],
  };

export const allApiPermissions: readonly ApiPermission[] = Object.freeze(
  Array.from(new Set(Object.values(permissions).flat())),
);

export function permissionsForRole(role: ApiRole): ApiPermission[] {
  return [...permissions[role]];
}

export function hasPermission(role: ApiRole, permission: ApiPermission) {
  return permissions[role]?.includes(permission) ?? false;
}
