import assert from "node:assert/strict";
import test from "node:test";
import {
  allApiPermissions,
  hasPermission,
  permissionsForRole,
} from "../../../../api/backend/domain/identity/access-control";

test("papéis conhecidos recebem apenas permissões declaradas", () => {
  for (const role of [
    "ADMIN",
    "GESTOR",
    "AGENTE_CAMPO",
    "LABORATORISTA",
    "DIGITADOR",
    "EPIDEMIOLOGISTA",
    "PROFISSIONAL_APS",
    "INTEGRATION",
  ] as const) {
    const grants = permissionsForRole(role);
    assert.equal(new Set(grants).size, grants.length);
    assert.ok(
      grants.every((permission) => allApiPermissions.includes(permission)),
    );
  }
});

test("permissão é decidida pelo papel e integração começa sem permissões", () => {
  assert.equal(hasPermission("GESTOR", "planning:manage"), true);
  assert.equal(hasPermission("AGENTE_CAMPO", "planning:manage"), false);
  assert.deepEqual(permissionsForRole("INTEGRATION"), []);
});
