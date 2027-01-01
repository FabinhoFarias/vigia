import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DashboardHeader,
  ProfileIdentityDetails,
} from "@/components/dashboard-header";
import { roleLabels } from "@/app/shared/identidade/permissions";

describe("identidade da sessão no cabeçalho", () => {
  test("renderiza nome, e-mail, iniciais e perfil de cada usuário autenticado", () => {
    const users = [
      {
        name: "Ana Lima",
        email: "ana.lima@example.test",
        role: "ADMIN" as const,
        initials: "AL",
      },
      {
        name: "João Pereira",
        email: "joao.pereira@example.test",
        role: "GESTOR" as const,
        initials: "JP",
      },
    ];

    for (const user of users) {
      const header = renderToStaticMarkup(
        React.createElement(DashboardHeader, {
          role: user.role,
          userName: user.name,
          userEmail: user.email,
          onRoleChange: async () => undefined,
          onLogout: () => undefined,
        }),
      );
      const details = renderToStaticMarkup(
        React.createElement(ProfileIdentityDetails, {
          name: user.name,
          email: user.email,
        }),
      );

      assert.match(header, new RegExp(user.name));
      assert.match(header, new RegExp(`>${user.initials}<`));
      assert.match(header, new RegExp(roleLabels[user.role]));
      assert.doesNotMatch(header, /Mariana Santos|Perfil de demonstração/);
      assert.match(details, new RegExp(user.name));
      assert.match(details, new RegExp(user.email.replaceAll(".", "\\.")));
    }
  });
});
