import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DashboardHeader,
  ProfileIdentityDetails,
} from "@/components/dashboard-header";
import { roleLabels } from "@/app/shared/identidade/permissions";

test("cabeçalho renderiza identidade da sessão sem nome demonstrativo fixo", () => {
  const sessions = [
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
  for (const session of sessions) {
    const header = renderToStaticMarkup(
      React.createElement(DashboardHeader, {
        role: session.role,
        userName: session.name,
        userEmail: session.email,
        onRoleChange: async () => undefined,
        onLogout: () => undefined,
      }),
    );
    const profile = renderToStaticMarkup(
      React.createElement(ProfileIdentityDetails, {
        name: session.name,
        email: session.email,
      }),
    );
    assert.match(header, new RegExp(session.name));
    assert.match(header, new RegExp(`>${session.initials}<`));
    assert.match(header, new RegExp(roleLabels[session.role]));
    assert.doesNotMatch(header, /Mariana Santos|Perfil de demonstração/);
    assert.match(profile, new RegExp(session.email.replaceAll(".", "\\.")));
  }
});
