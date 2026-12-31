import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const sourceRoots = ["app", "components", "api", "tests", "scripts", ".github"];
const legacyPath = ["/territorio", "conferencia"].join("-");

async function filesUnder(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      if (entry.name === "node_modules" || entry.name === ".next") return [];
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) return filesUnder(filename);
      return /\.(?:ts|tsx|js|mjs|yml|yaml)$/.test(entry.name) ? [filename] : [];
    }),
  );
  return nested.flat();
}

test("código e workflows não voltam a usar a rota legada de conferência", async () => {
  const files = (
    await Promise.all(
      sourceRoots.map((directory) => filesUnder(path.join(root, directory))),
    )
  ).flat();
  const matches = [];
  for (const filename of files) {
    const contents = await readFile(filename, "utf8");
    if (contents.includes(legacyPath))
      matches.push(path.relative(root, filename));
  }
  assert.deepEqual(matches, []);
});

test("a atualização da política municipal invalida os dados da ficha do ACE", async () => {
  const action = await readFile(
    path.join(root, "app/(dashboard)/configuracao-municipal/actions.ts"),
    "utf8",
  );
  assert.match(action, /updateTag\(`vigia:\$\{identity\.municipalityId\}`\)/);
  assert.match(action, /revalidatePath\("\/visitas"\)/);
  assert.match(action, /revalidatePath\("\/visitas\/\[idImovel\]", "page"\)/);
  assert.match(action, /export async function updateMunicipalConfiguration/);
  assert.match(action, /method: "PUT"/);
  for (const route of [
    "/usuarios",
    "/laboratorio",
    "/estoque",
    "/mapas",
    "/saneamento",
    "/atividades-do-ciclo",
  ])
    assert.ok(action.includes(`"${route}"`), `rota sem revalidação: ${route}`);
});

test("falha de API não encerra uma sessão válida e o painel não depende da configuração administrativa", async () => {
  const [errorBoundary, dashboard] = await Promise.all([
    readFile(path.join(root, "app/(dashboard)/error.tsx"), "utf8"),
    readFile(path.join(root, "app/(dashboard)/painel/page.tsx"), "utf8"),
  ]);
  assert.doesNotMatch(errorBoundary, /router\.replace\("\/login"\)/);
  assert.match(errorBoundary, /startRetry\(\(\) => retry\(\)\)/);
  assert.match(errorBoundary, /disabled=\{isRetrying\}/);
  assert.match(errorBoundary, /isRetrying \? "Carregando/);
  assert.match(errorBoundary, /animate-spin/);
  assert.match(dashboard, /apiServices\.municipalContext\(\)/);
  assert.doesNotMatch(dashboard, /"\/v1\/configuracao-municipal"/);
  assert.match(dashboard, /municipalContextUnavailable/);
});

test("atividades do ciclo revalida o ciclo e mantém a API de tarefas isolada", async () => {
  const [actions, services] = await Promise.all([
    readFile(
      path.join(root, "app/(dashboard)/atividades-do-ciclo/actions.ts"),
      "utf8",
    ),
    readFile(path.join(root, "app/api/services.ts"), "utf8"),
  ]);
  assert.match(actions, /\/v1\/auth\/me/);
  assert.match(actions, /vigia:\$\{identity\.municipalityId\}/);
  assert.match(actions, /revalidatePath\("\/atividades-do-ciclo"\)/);
  assert.match(actions, /revalidatePath\("\/painel"\)/);
  assert.match(services, /\/v1\/tarefas/);
  assert.match(services, /cycleId \? \{ cycleId \}/);
  assert.match(services, /\/\$\{encodeURIComponent\(taskId\)\}\/submit/);
  assert.match(services, /\/\$\{encodeURIComponent\(taskId\)\}\/review/);
});

test("rotas antigas não mantêm workspaces duplicados", async () => {
  const [activities, oldPlanning] = await Promise.all([
    readFile(
      path.join(root, "app/(dashboard)/atividades-do-ciclo/page.tsx"),
      "utf8",
    ),
    readFile(path.join(root, "app/(dashboard)/planejamento/page.tsx"), "utf8"),
  ]);
  assert.match(activities, /apiServices\.tasks\("", "", selectedCycle\.id\)/);
  assert.match(oldPlanning, /redirect\([\s\S]*\/atividades-do-ciclo/);
  await assert.rejects(
    readFile(path.join(root, "app/(dashboard)/tarefas/page.tsx"), "utf8"),
  );
});

test("o modal de moradores declara controles de foco, teclado e rolagem", async () => {
  const component = await readFile(
    path.join(root, "components/visitas/property-visit-form.tsx"),
    "utf8",
  );
  assert.match(component, /aria-modal="true"/);
  assert.match(component, /aria-describedby="resident-dialog-description"/);
  assert.match(component, /residentsDialogRef\.current\?\.focus\(\)/);
  assert.match(component, /event\.key === "Escape"/);
  assert.match(component, /document\.body\.style\.overflow = "hidden"/);
  assert.match(component, /const trigger = residentsTriggerRef\.current/);
  assert.match(component, /trigger\?\.focus\(\)/);
  assert.match(component, /statusVinculoAps === "AMBIGUO"/);
});

test("workspace legado delega ao redirecionamento por perfil e rotas atuais têm gate", async () => {
  const [legacyPage, reportsPage, territoryPage] = await Promise.all([
    readFile(
      path.join(root, "app/(dashboard)/digitacao-relatorios/page.tsx"),
      "utf8",
    ),
    readFile(
      path.join(root, "app/(dashboard)/relatorios-conferencia/page.tsx"),
      "utf8",
    ),
    readFile(
      path.join(root, "app/(dashboard)/conferencia-territorial/page.tsx"),
      "utf8",
    ),
  ]);
  assert.match(legacyPage, /redirect\(getLegacyDigitizationRedirect\(role\)\)/);
  assert.match(
    reportsPage,
    /canAccessPath\(role, "\/relatorios-conferencia"\)/,
  );
  assert.match(
    territoryPage,
    /canAccessPath\(role, "\/conferencia-territorial"\)/,
  );
});

test("observações da ficha chegam ao painel com autoria e referência do imóvel", async () => {
  const [page, dashboard] = await Promise.all([
    readFile(path.join(root, "app/(dashboard)/painel/page.tsx"), "utf8"),
    readFile(
      path.join(root, "components/vigilancia/manager-operations-dashboard.tsx"),
      "utf8",
    ),
  ]);
  assert.match(page, /formulario\?\.observacoes/);
  assert.match(page, /managerObservations:/);
  assert.match(dashboard, /title="Observações para o gestor"/);
  assert.match(dashboard, /item\.ace/);
  assert.match(dashboard, /item\.propertyId/);
  assert.match(dashboard, /item\.observation/);
});

test("o runner de produção recusa execução local e existe um comando E2E local", async () => {
  const runner = path.join(root, "scripts/run-e2e-production.mjs");
  const result = spawnSync(process.execPath, [runner], {
    cwd: root,
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "" },
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /só pode rodar no job CI/);
  const packageJson = JSON.parse(
    await readFile(path.join(root, "package.json"), "utf8"),
  );
  assert.equal(packageJson.scripts["test:e2e"], "node scripts/run-e2e.mjs");
  assert.equal(
    packageJson.scripts["test:e2e:local"],
    "node scripts/run-e2e.mjs",
  );
});

test("npm test inclui E2E sob solicitação local ou no job de produção", async () => {
  const runAll = await readFile(path.join(root, "tests/run-all.mjs"), "utf8");
  const workflow = await readFile(
    path.join(root, ".github/workflows/e2e-smoke.yml"),
    "utf8",
  );
  assert.match(runAll, /RUN_E2E === "true"/);
  assert.match(runAll, /E2E_PRODUCTION === "true"/);
  assert.match(runAll, /scopes\.push\(\["E2E Playwright", "test:e2e"\]\)/);
  assert.match(workflow, /npm test/);
});
