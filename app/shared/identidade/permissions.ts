import { userRoles } from "@/app/api/contracts";
import type { Role } from "@/app/api/contracts";

export const roles = userRoles;
export type { Role };

/** Rota inicial apresentada quando o usuário troca de perfil. */
export const roleHomeRoutes: Record<Role, string> = {
  ADMIN: "/painel",
  GESTOR: "/painel",
  EPIDEMIOLOGISTA: "/painel",
  AGENTE_CAMPO: "/visitas",
  LABORATORISTA: "/laboratorio",
  DIGITADOR: "/digitacao-fichas",
  PROFISSIONAL_APS: "/painel",
};

export function getRoleHomeRoute(role: Role) {
  return roleHomeRoutes[role];
}

/** Resolve o destino pós-login sem aceitar um bookmark incompatível com o perfil. */
export function getPostLoginRoute(
  role: Role,
  requestedRedirect?: string | null,
) {
  if (role === "ADMIN") return getRoleHomeRoute(role);
  if (
    requestedRedirect?.startsWith("/") &&
    !requestedRedirect.startsWith("//") &&
    canAccessPath(role, requestedRedirect)
  )
    return requestedRedirect;
  return getRoleHomeRoute(role);
}

/** Retorna a página inicial do perfil quando ele tenta abrir uma rota restrita. */
export function getUnauthorizedRouteRedirect(role: Role, pathname: string) {
  return canAccessPath(role, pathname) ? null : getRoleHomeRoute(role);
}

/** Resolve o destino dos bookmarks antigos sem expor áreas fora do perfil. */
export function getLegacyDigitizationRedirect(role: Role) {
  if (canAccessPath(role, "/relatorios-conferencia"))
    return "/relatorios-conferencia";
  if (canAccessPath(role, "/digitacao-fichas")) return "/digitacao-fichas";
  return getRoleHomeRoute(role);
}

export const roleLabels: Record<Role, string> = {
  ADMIN: "Administrador do Sistema",
  GESTOR: "Gestor de Saúde Municipal",
  EPIDEMIOLOGISTA: "Epidemiologista / Pesquisador",
  AGENTE_CAMPO: "Agente de Endemias",
  LABORATORISTA: "ACE Laboratorista",
  DIGITADOR: "Digitador / Operador",
  PROFISSIONAL_APS: "Profissional da Atenção Primária",
};

export const permissions = [
  "dashboard:view",
  "diagnosis:view",
  "diagnosis:advanced",
  "ingestion:manage",
  "simulation:view",
  "users:manage",
  "model:calibrate",
  "data:download",
  "reports:export",
  "reports:review",
  "routes:approve",
  "territory:manage",
  "municipality:configure",
  "field:routes",
  "laboratory:manage",
  "records:transcribe",
  "ai:manage",
  "aps:alerts",
  "tasks:view",
  "tasks:manage",
  "tasks:execute",
  "tasks:review",
] as const;

export type Permission = (typeof permissions)[number];

const rolePermissions: Record<Role, readonly Permission[]> = {
  ADMIN: permissions,
  GESTOR: [
    "dashboard:view",
    "ingestion:manage",
    "routes:approve",
    "territory:manage",
    "reports:export",
    "reports:review",
    "records:transcribe",
    "aps:alerts",
    "tasks:view",
    "tasks:manage",
    "tasks:review",
  ],
  EPIDEMIOLOGISTA: [
    "dashboard:view",
    "data:download",
    "reports:review",
    "aps:alerts",
    "tasks:view",
  ],
  AGENTE_CAMPO: [
    "dashboard:view",
    "field:routes",
    "records:transcribe",
    "tasks:view",
    "tasks:execute",
  ],
  LABORATORISTA: [
    "dashboard:view",
    "laboratory:manage",
    "reports:export",
    "tasks:view",
  ],
  DIGITADOR: [
    "dashboard:view",
    "records:transcribe",
    "reports:export",
    "tasks:view",
  ],
  PROFISSIONAL_APS: [
    "dashboard:view",
    "diagnosis:view",
    "aps:alerts",
    "tasks:view",
  ],
};

export function hasPermission(role: Role, permission: Permission) {
  return rolePermissions[role].includes(permission);
}

export function canAccessPath(role: Role, pathname: string) {
  // A página pessoal é uma configuração da própria conta e está disponível
  // para qualquer identidade autenticada, sem depender das permissões do módulo.
  if (pathname === "/perfil") return true;

  const routePermissions: Record<string, Permission> = {
    "/painel": "dashboard:view",
    // A gestão pode consultar qualquer imóvel e o histórico do ACE; o
    // permissionamento de escrita continua sendo aplicado pela API.
    "/visitas": "dashboard:view",
    "/laboratorio": "laboratory:manage",
    "/digitacao-fichas": "records:transcribe",
    "/relatorios-conferencia": "reports:review",
    "/digitacao-relatorios": "dashboard:view",
    "/conferencia-territorial": "territory:manage",
    "/estoque": "dashboard:view",
    "/saneamento": "dashboard:view",
    "/mapas": "dashboard:view",
    "/hotspots": "dashboard:view",
    "/priorizacao-territorial": "ai:manage",
    "/diagnostico": "ai:manage",
    "/ingestao": "ingestion:manage",
    "/simulacao": "ai:manage",
    "/atividades-do-ciclo": "dashboard:view",
    "/planejamento": "dashboard:view",
    "/configuracao-municipal": "municipality:configure",
    "/usuarios/ace": "dashboard:view",
    "/usuarios": "users:manage",
  };
  const path = Object.keys(routePermissions).find(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
  return path ? hasPermission(role, routePermissions[path]) : false;
}
