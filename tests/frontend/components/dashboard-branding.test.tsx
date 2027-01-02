import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  brandPrimaryContrastMode,
  DEFAULT_BRAND_PRIMARY_COLOR,
  sanitizeBrandPrimaryColor,
} from "@/app/api/contracts";
import { DashboardHeader } from "@/components/dashboard-header";
import { DashboardSidebar } from "@/components/dashboard-sidebar";
import { dashboardBrandStyle } from "@/components/plataforma/dashboard-shell";

test("branding aceita somente hexadecimal completo e usa fallback seguro", () => {
  assert.equal(sanitizeBrandPrimaryColor("#12aBcD"), "#12aBcD");
  for (const invalid of [
    "javascript:alert(1)",
    "expression(alert(1))",
    "#123",
    "#12abcz",
    "#123456; color: red",
    null,
    undefined,
  ]) {
    assert.equal(
      sanitizeBrandPrimaryColor(invalid),
      DEFAULT_BRAND_PRIMARY_COLOR,
    );
  }
});

test("shell injeta somente a propriedade de cor já sanitizada", () => {
  assert.deepEqual(dashboardBrandStyle("#123456"), {
    "--brand-primary": "#123456",
  });
  assert.deepEqual(dashboardBrandStyle("expression(alert(1))"), {
    "--brand-primary": DEFAULT_BRAND_PRIMARY_COLOR,
  });
});

test("layout exige a cor persistida e não usa cache ou cor padrão", async () => {
  const layout = await readFile(
    path.join(process.cwd(), "app/(dashboard)/layout.tsx"),
    "utf8",
  );
  const services = await readFile(
    path.join(process.cwd(), "app/api/services.ts"),
    "utf8",
  );
  assert.match(layout, /apiServices\.municipalBranding\(\)/);
  assert.match(layout, /prefeitura não possui cor de marca válida cadastrada/);
  assert.doesNotMatch(layout, /DEFAULT_BRAND_PRIMARY_COLOR/);
  assert.doesNotMatch(services, /municipalBranding:[\s\S]{0,220}force-cache/);
});

test("sidebar usa a marca dinâmica no item ativo desktop e móvel", () => {
  const sidebar = renderToStaticMarkup(
    React.createElement(DashboardSidebar, {
      pathname: "/painel",
      items: [
        {
          href: "/painel",
          label: "Painel",
          icon: "dashboard",
          display: "todos",
        },
      ],
      expanded: false,
      onMouseEnter: () => undefined,
      onMouseLeave: () => undefined,
    }),
  );
  assert.equal((sidebar.match(/bg-brand-primary/g) ?? []).length, 2);
  assert.equal((sidebar.match(/text-brand-primary-contrast/g) ?? []).length, 2);
  assert.match(sidebar, /focus-visible:outline-brand-primary/);
});

test("CTAs de workspaces autenticados usam tokens de marca", async () => {
  const files = [
    "components/planejamento/cycle-planning.tsx",
    "components/visitas/property-visit-form.tsx",
    "components/tarefas/tasks-workspace.tsx",
    "components/gestao/sanitation-workspace.tsx",
    "components/administracao/municipal-configuration.tsx",
    "components/vigilancia/overview-dashboard.tsx",
    "components/digitacao/consolidated-reports.tsx",
  ];
  for (const file of files) {
    const source = await readFile(path.join(process.cwd(), file), "utf8");
    assert.match(
      source,
      /bg-brand-primary/,
      `${file} deve usar a cor institucional`,
    );
    assert.doesNotMatch(
      source,
      /bg-emerald-800/,
      `${file} não deve fixar CTAs em verde`,
    );
    assert.doesNotMatch(
      source,
      /bg-blue-(700|800)/,
      `${file} não deve fixar CTAs em azul`,
    );
  }
  const visits = await readFile(
    path.join(process.cwd(), "components/visitas/visits-workspace.tsx"),
    "utf8",
  );
  assert.match(visits, /VISITADO:[\s\S]*?border-brand-primary/);
});

test("não resta utilitário verde fixo no painel autenticado", async () => {
  async function collect(directory: string): Promise<string[]> {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map(async (entry) => {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) return collect(filename);
        return entry.isFile() && filename.endsWith(".tsx") ? [filename] : [];
      }),
    );
    return nested.flat();
  }

  const root = process.cwd();
  const files = [
    ...(await collect(path.join(root, "components"))),
    ...(await collect(path.join(root, "app/(dashboard)"))),
  ].filter(
    (filename) =>
      !filename.endsWith("components/identidade/login-form.tsx") &&
      !filename.endsWith("components/plataforma/login-welcome-message.tsx"),
  );
  const fixedGreenUtilities =
    /(?:bg|border|text|ring|accent)-(?:emerald|teal|green)-|(?:bg|border|text|ring|accent)-vigia-green\b/;
  for (const filename of files) {
    const source = await readFile(filename, "utf8");
    assert.doesNotMatch(
      source,
      fixedGreenUtilities,
      `${path.relative(root, filename)} deve usar tokens de marca no painel`,
    );
  }
});

test("mapas e telas operacionais não mantêm uma cor primária própria", async () => {
  const files = [
    "components/operacao/google-map-viewport.tsx",
    "components/operacao/google-hotspot-map.tsx",
    "components/vigilancia/manager-operations-dashboard.tsx",
    "components/digitacao/manual-entry-form.tsx",
    "components/laboratorio/analysis-form.tsx",
    "components/laboratorio/sample-summary.tsx",
    "components/digitacao/consolidated-reports.tsx",
  ];
  for (const file of files) {
    const source = await readFile(path.join(process.cwd(), file), "utf8");
    assert.match(source, /brand-primary|--brand-primary/);
    assert.doesNotMatch(source, /#006b4f|#54b88d|bg-vigia-green/);
  }
  const reportsRoute = await readFile(
    path.join(process.cwd(), "app/(dashboard)/relatorios-conferencia/page.tsx"),
    "utf8",
  );
  assert.doesNotMatch(reportsRoute, /primaryColor|municipalConfiguration/);
});

test("destaques calculam texto contrastante e o cabeçalho mantém foco visível da marca", () => {
  assert.equal(brandPrimaryContrastMode("#000000"), "light");
  assert.equal(brandPrimaryContrastMode("#ffffff"), "dark");
  const header = renderToStaticMarkup(
    React.createElement(DashboardHeader, {
      role: "ADMIN",
      userName: "Ana Lima",
      userEmail: "ana@example.test",
      onRoleChange: async () => undefined,
      onLogout: () => undefined,
    }),
  );
  assert.match(header, /focus-visible:outline-brand-primary/);
  assert.match(header, /text-brand-primary/);
  assert.match(header, /aria-haspopup="menu"/);
});
