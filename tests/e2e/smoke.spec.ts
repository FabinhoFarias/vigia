import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers/auth";

test("isolates admin and ACE sessions and enforces role-specific routes", async ({
  browser,
}) => {
  const adminContext = await browser.newContext();
  const aceContext = await browser.newContext();
  const admin = await adminContext.newPage();
  const ace = await aceContext.newPage();

  await loginAs(admin, "ADMIN");
  await expect(admin).toHaveURL(/\/painel/);
  await loginAs(ace, "AGENTE_CAMPO");
  await expect(ace).toHaveURL(/\/visitas/);

  const adminCookies = await adminContext.cookies();
  const aceCookies = await aceContext.cookies();
  const adminSession = adminCookies.find((cookie) =>
    cookie.name.includes("vigia_access_token"),
  );
  const aceSession = aceCookies.find((cookie) =>
    cookie.name.includes("vigia_access_token"),
  );
  expect(adminSession?.value).toBeTruthy();
  expect(aceSession?.value).toBeTruthy();
  expect(adminSession?.value).not.toBe(aceSession?.value);

  await ace.goto("/configuracao-municipal");
  await expect(ace).toHaveURL(/\/visitas/);
  await admin.goto("/conferencia-territorial");
  await expect(
    admin.locator("main").getByRole("heading", {
      name: /Conferência territorial/i,
    }),
  ).toBeVisible();
  const retiredRoute = ["/territorio", "conferencia"].join("-");
  const legacyResponse = await ace.goto(retiredRoute);
  expect(legacyResponse?.status()).toBe(404);

  await adminContext.close();
  await aceContext.close();
});

test("redireciona bookmarks de digitação conforme o perfil", async ({
  browser,
}) => {
  const managerContext = await browser.newContext();
  const aceContext = await browser.newContext();
  const manager = await managerContext.newPage();
  const ace = await aceContext.newPage();
  await loginAs(manager, "GESTOR");
  await manager.goto("/digitacao-relatorios");
  await expect(manager).toHaveURL(/\/relatorios-conferencia/);
  await loginAs(ace, "AGENTE_CAMPO");
  await ace.goto("/digitacao-relatorios");
  await expect(ace).toHaveURL(/\/digitacao-fichas/);
  await managerContext.close();
  await aceContext.close();
});

test("navega pelos módulos gerenciais integrados", async ({ page }) => {
  await loginAs(page, "GESTOR");
  for (const route of [
    "/painel",
    "/estoque",
    "/laboratorio",
    "/saneamento",
    "/atividades-do-ciclo",
  ]) {
    await page.goto(route);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByRole("heading").first()).toBeVisible();
  }
});
