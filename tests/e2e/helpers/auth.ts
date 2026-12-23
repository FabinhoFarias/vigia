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
    const responseBody = await response.text();
    const localRateLimitHint =
      response.status() === 429
        ? " Reinicie a API local com E2E_LOCAL_TESTS=true npm run api:dev e repita a suíte."
        : "";
    throw new Error(
      `Login ${role} falhou com HTTP ${response.status()}: ${responseBody}.${localRateLimitHint}`,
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
  const saveResponse = page.waitForResponse((response) => {
    const headers = response.request().headers();
    return response.request().method() === "POST" && "next-action" in headers;
  });
  await page
    .getByRole("button", { name: "Aplicar expediente de demonstração" })
    .click();
  const response = await saveResponse;
  if (!response.ok()) {
    throw new Error(
      `Salvar política municipal falhou: HTTP ${response.status()}`,
    );
  }
  await expect(
    page.getByRole("status").filter({ hasText: /Expediente salvo para/ }),
  ).toBeVisible();
}
