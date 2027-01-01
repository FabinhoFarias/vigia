import assert from "node:assert/strict";
import { test } from "node:test";
import { userRoles } from "@/app/api/contracts";
import { navigationItems } from "@/app/shared/plataforma/navigation";
import {
  canAccessPath,
  getPostLoginRoute,
  getLegacyDigitizationRedirect,
  getRoleHomeRoute,
  getUnauthorizedRouteRedirect,
} from "@/app/shared/identidade/permissions";

test("cada perfil tem uma página inicial que pode acessar", () => {
  for (const role of userRoles) {
    const home = getRoleHomeRoute(role);

    assert.ok(home, `perfil ${role} precisa de uma rota inicial`);
    assert.equal(
      canAccessPath(role, home),
      true,
      `perfil ${role} precisa ter acesso à própria rota inicial ${home}`,
    );
  }
});

test("todo perfil autenticado pode abrir a própria página de perfil", () => {
  for (const role of userRoles)
    assert.equal(canAccessPath(role, "/perfil"), true, role);
});

test("ADMIN entra no painel e redirects de outros perfis respeitam permissões", () => {
  assert.equal(getPostLoginRoute("ADMIN", "/laboratorio"), "/painel");
  assert.equal(
    getPostLoginRoute("GESTOR", "/relatorios-conferencia"),
    "/relatorios-conferencia",
  );
  assert.equal(getPostLoginRoute("GESTOR", "/laboratorio"), "/painel");
  assert.equal(
    getPostLoginRoute("AGENTE_CAMPO", "//externo.example"),
    "/visitas",
  );
});

test("rota permitida não causa redirecionamento", () => {
  assert.equal(getUnauthorizedRouteRedirect("AGENTE_CAMPO", "/visitas"), null);
  assert.equal(
    getUnauthorizedRouteRedirect("AGENTE_CAMPO", "/digitacao-fichas"),
    null,
  );
  assert.equal(
    getUnauthorizedRouteRedirect("DIGITADOR", "/digitacao-fichas"),
    null,
  );
  assert.equal(
    getUnauthorizedRouteRedirect("GESTOR", "/relatorios-conferencia"),
    null,
  );
  assert.equal(
    getUnauthorizedRouteRedirect("EPIDEMIOLOGISTA", "/relatorios-conferencia"),
    null,
  );
});

test("atividades do ciclo reúne planejamento e tarefas para todos os perfis", () => {
  assert.equal(
    navigationItems.some((item) => item.href === "/atividades-do-ciclo"),
    true,
  );
  for (const role of userRoles)
    assert.equal(canAccessPath(role, "/atividades-do-ciclo"), true, role);
  assert.equal(canAccessPath("GESTOR", "/tarefas"), false);
  assert.equal(canAccessPath("AGENTE_CAMPO", "/tarefas"), false);
});

test("relatórios ficam restritos à gestão e à epidemiologia", () => {
  assert.equal(
    getUnauthorizedRouteRedirect("DIGITADOR", "/relatorios-conferencia"),
    getRoleHomeRoute("DIGITADOR"),
  );
  assert.equal(
    getUnauthorizedRouteRedirect("AGENTE_CAMPO", "/relatorios-conferencia"),
    getRoleHomeRoute("AGENTE_CAMPO"),
  );
});

test("rotas separadas preservam a matriz de acesso e os bookmarks antigos", () => {
  const visibleRoutes = new Set(navigationItems.map(({ href }) => href));
  for (const route of [
    "/digitacao-fichas",
    "/relatorios-conferencia",
    "/conferencia-territorial",
  ])
    assert.equal(visibleRoutes.has(route), true, `navegação ausente: ${route}`);

  for (const role of ["ADMIN", "GESTOR"] as const)
    assert.equal(canAccessPath(role, "/conferencia-territorial"), true);
  for (const role of [
    "AGENTE_CAMPO",
    "LABORATORISTA",
    "DIGITADOR",
    "PROFISSIONAL_APS",
    "EPIDEMIOLOGISTA",
  ] as const)
    assert.equal(canAccessPath(role, "/conferencia-territorial"), false);

  assert.equal(
    getLegacyDigitizationRedirect("GESTOR"),
    "/relatorios-conferencia",
  );
  assert.equal(
    getLegacyDigitizationRedirect("EPIDEMIOLOGISTA"),
    "/relatorios-conferencia",
  );
  assert.equal(getLegacyDigitizationRedirect("DIGITADOR"), "/digitacao-fichas");
  assert.equal(
    getLegacyDigitizationRedirect("AGENTE_CAMPO"),
    "/digitacao-fichas",
  );
  assert.equal(
    getLegacyDigitizationRedirect("LABORATORISTA"),
    getRoleHomeRoute("LABORATORISTA"),
  );
});
