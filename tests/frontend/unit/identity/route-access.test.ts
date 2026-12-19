import assert from "node:assert/strict";
import { test } from "node:test";
import { userRoles } from "@/app/api/contracts";
import {
  canAccessPath,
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
