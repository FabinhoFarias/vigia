import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DashboardHeader,
  ProfileActionsMenu,
} from "@/components/dashboard-header";
import {
  createProfileUpdatePayload,
  ProfileEditor,
} from "@/components/identidade/profile-editor";
import { LoginWelcomeMessage } from "@/components/plataforma/login-welcome-message";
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
    assert.match(header, new RegExp(session.name));
    assert.match(header, new RegExp(`>${session.initials}<`));
    assert.match(header, new RegExp(roleLabels[session.role]));
    assert.match(header, /aria-haspopup="menu"/);
    assert.match(header, /aria-controls="profile-actions-panel"/);
    assert.match(header, /aria-expanded="false"/);
    assert.doesNotMatch(header, /ChevronDown/);
    assert.doesNotMatch(header, /Mariana Santos|Perfil de demonstração/);
  }

  const welcome = renderToStaticMarkup(
    React.createElement(LoginWelcomeMessage, { userName: "Ana Lima" }),
  );
  assert.match(welcome, /role="status"/);
  assert.match(welcome, /Boas-vindas, Ana Lima!/);
  assert.match(welcome, /preparando sua interface/i);
  assert.match(welcome, /min-h-screen.*items-center.*justify-center/);
  assert.doesNotMatch(welcome, /animate-spin|loader/i);
});

test("menu do cabeçalho contém somente editar perfil e sair", () => {
  const menu = renderToStaticMarkup(
    React.createElement(ProfileActionsMenu, {
      id: "profile-actions-panel",
      onLogout: () => undefined,
    }),
  );
  assert.equal((menu.match(/role="menuitem"/g) ?? []).length, 2);
  assert.match(menu, /href="\/perfil"/);
  assert.match(menu, /Editar perfil/);
  assert.match(menu, /Sair da plataforma/);
  assert.doesNotMatch(menu, /Prévia local|Perfil demonstrativo|@example/);
});

test("formulário de perfil envia nome e senhas sem IDs e exibe contexto somente leitura", () => {
  const editor = renderToStaticMarkup(
    React.createElement(ProfileEditor, {
      initialName: "Ana Lima",
      email: "ana@example.test",
      initialRole: "GESTOR",
      municipalityName: "Prefeitura de Teste",
      initialAvatarReference: null,
    }),
  );
  assert.match(editor, /Nome completo/);
  assert.match(editor, /Senha atual/);
  assert.match(editor, /Nova senha/);
  assert.match(editor, /Confirmar nova senha/);
  assert.match(editor, /Referência externa da foto/);
  assert.match(editor, /Prefeitura de Teste/);
  assert.match(editor, /não envia nem hospeda arquivos de imagem/);
  assert.doesNotMatch(editor, /type="file"|Selecionar perfil demonstrativo/);
  assert.deepEqual(
    createProfileUpdatePayload(
      "Ana Lima",
      "senha-atual",
      "senha-nova-12",
      "https://images.example.test/avatar.png",
    ),
    {
      name: "Ana Lima",
      avatarReference: "https://images.example.test/avatar.png",
      currentPassword: "senha-atual",
      newPassword: "senha-nova-12",
    },
  );
});
