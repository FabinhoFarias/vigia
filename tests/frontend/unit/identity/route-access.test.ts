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
});

test("rota não autorizada redireciona para a página inicial do perfil", () => {
  assert.equal(
    getUnauthorizedRouteRedirect("AGENTE_CAMPO", "/digitacao-relatorios"),
    getRoleHomeRoute("AGENTE_CAMPO"),
  );
});
