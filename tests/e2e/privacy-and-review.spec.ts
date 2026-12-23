import { expect, test } from "@playwright/test";
import { loginAs, savePrivacySettings } from "./helpers/auth";

test("mudanças na política atualizam a ficha do ACE e restauram as configurações demonstrativas", async ({
  browser,
}) => {
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await loginAs(admin, "ADMIN");
  await admin.goto("/configuracao-municipal");
  const allowControl = admin.getByLabel(
    "Permitir consulta dos dados do morador pelo ACE",
  );
  const maskControl = admin.getByLabel("Mascarar CPF para o ACE");
  const original = {
    allowResidents: await allowControl.isChecked(),
    maskCpf: await maskControl.isChecked(),
  };

  try {
    await savePrivacySettings(admin, { allowResidents: true, maskCpf: true });
    const aceContext = await browser.newContext();
    const ace = await aceContext.newPage();
    await loginAs(ace, "AGENTE_CAMPO");

    for (const propertyId of ["property-1", "property-100"]) {
      await ace.goto(`/visitas/${propertyId}`);
      await expect(ace.getByLabel("Observações para o gestor")).toBeVisible();
      const trigger = ace.getByRole("button", { name: "Ver moradores" });
      await trigger.click();
      const dialog = ace.getByRole("dialog", {
        name: "Moradores responsáveis",
      });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(/CPF:/).first()).toBeVisible();
      await expect(dialog).toContainText(/\*\*\*/);

      const overlay = ace.locator("body > div").filter({ has: dialog });
      await expect(overlay).toHaveClass(/bg-white\/95/);
      await ace.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    }

    await savePrivacySettings(admin, { allowResidents: true, maskCpf: false });
    await ace.goto("/visitas/property-1");
    await ace.getByRole("button", { name: "Ver moradores" }).click();
    const unmaskedDialog = ace.getByRole("dialog", {
      name: "Moradores responsáveis",
    });
    await expect(unmaskedDialog).toContainText(/CPF: \d{11}/);

    await savePrivacySettings(admin, {
      allowResidents: false,
      maskCpf: original.maskCpf,
    });
    await ace.goto("/visitas/property-1");
    const disabledResidentsButton = ace.getByRole("button", {
      name: "Ver moradores",
    });
    await expect(disabledResidentsButton).toBeDisabled();
    await expect(ace.locator("body")).not.toContainText(
      /Ana Beatriz Silva|Carlos Eduardo Lima/,
    );
    await aceContext.close();
  } finally {
    await savePrivacySettings(admin, original);
    await adminContext.close();
  }
});

test("RF-026 permite devolver, corrigir, aprovar e reabrir o recorte", async ({
  page,
}) => {
  await loginAs(page, "GESTOR");
  await page.goto("/relatorios-conferencia");
  await page.getByRole("button", { name: "Devolver para correção" }).click();
  await page.getByLabel("Motivo da devolução").selectOption({ index: 1 });
  await page
    .getByLabel("Motivo detalhado / correção necessária")
    .fill("Conferir os totais da ficha semanal.");
  await page.getByRole("button", { name: "Confirmar devolução" }).click();
  await expect(page.getByText("Devolvido para correção")).toBeVisible();
  await page
    .getByLabel("Nota da correção simulada")
    .fill("Totais revisados e consolidado atualizado.");
  await page
    .getByRole("button", { name: "Registrar correção simulada" })
    .click();
  await expect(page.getByText("Corrigido (simulação)")).toBeVisible();
  await page
    .getByRole("button", { name: "Aprovar e fechar relatório" })
    .click();
  await page
    .getByLabel("Justificativa da aprovação")
    .fill("Dados conferidos com as fichas.");
  await page
    .getByRole("button", { name: "Confirmar aprovação e fechar" })
    .click();
  await expect(page.getByText("APROVADO_FECHADO")).toBeVisible();
  await page
    .getByLabel("Justificativa para reabrir")
    .fill("Nova ficha recebida para revisão.");
  await page.getByRole("button", { name: "Reabrir conferência" }).click();
  await expect(page.getByText("Em conferência")).toBeVisible();
});
