import { expect, type Page } from "@playwright/test";

export const demoPassword = "vigia123";

export async function loginAs(page: Page, role: string) {
  await page.goto("/login");
  await page.getByLabel("Perfil inicial").selectOption(role);
  await page.getByLabel("Senha").fill(demoPassword);
  const loginResponse = page.waitForResponse((response) =>
    response.url().endsWith("/api/auth/login"),
  );
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  const response = await loginResponse;
  if (!response.ok()) {
    throw new Error(
      `Login ${role} falhou com HTTP ${response.status()}: ${await response.text()}`,
    );
  }
  await expect(page).not.toHaveURL(/\/login/);
}

export async function savePrivacySettings(
  page: Page,
  options: { allowResidents: boolean; maskCpf: boolean },
) {
  const allowResidents = page.getByLabel(
    "Permitir consulta dos dados do morador pelo ACE",
  );
  const maskCpf = page.getByLabel("Mascarar CPF para o ACE");
  if ((await allowResidents.isChecked()) !== options.allowResidents) {
    await allowResidents.setChecked(options.allowResidents);
  }
  if ((await maskCpf.isChecked()) !== options.maskCpf) {
    await maskCpf.setChecked(options.maskCpf);
  }
  await page
    .getByRole("button", { name: "Aplicar expediente de demonstração" })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: /Expediente salvo para/ }),
  ).toBeVisible();
}
