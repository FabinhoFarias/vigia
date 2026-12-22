import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers/auth";

test("gestor cria tarefa, ACE envia para aprovação e gestor aprova", async ({
  browser,
}) => {
  const managerContext = await browser.newContext();
  const aceContext = await browser.newContext();
  const manager = await managerContext.newPage();
  const ace = await aceContext.newPage();
  const title = "Pesquisa vetorial especial";

  try {
    await loginAs(manager, "GESTOR");
    await manager.goto("/atividades-do-ciclo?ciclo=ciclo-2026-6");
    await manager.getByLabel("Título").selectOption({ label: title });
    await manager.getByLabel("Bairro ou território").selectOption({ index: 1 });
    await manager.getByRole("checkbox", { name: "João Pedro Alves" }).check();
    await manager.getByLabel("Prazo").fill("2026-12-29");
    await manager
      .getByLabel("Descrição")
      .fill("Conferir o retorno e atualizar o registro de campo.");
    await manager
      .getByRole("button", { name: "Adicionar ação e atribuir ao ACE" })
      .click();
    await expect(
      manager.getByRole("heading", { name: title }).first(),
    ).toBeVisible();

    await loginAs(ace, "AGENTE_CAMPO");
    await ace.goto("/atividades-do-ciclo?ciclo=ciclo-2026-6");
    await expect(
      ace.getByRole("heading", { name: title }).first(),
    ).toBeVisible();
    await ace
      .getByRole("button", { name: "Marcar como feita (aguardando aprovação)" })
      .click();
    await expect(ace.getByText("Aguardando aprovação")).toBeVisible();
    await expect(
      ace.getByRole("button", { name: "Aprovar atividade" }),
    ).toHaveCount(0);

    await manager.goto("/atividades-do-ciclo?ciclo=ciclo-2026-6");
    await expect(manager.getByText("Aguardando aprovação")).toBeVisible();
    await manager.getByRole("button", { name: "Aprovar atividade" }).click();
    await expect(manager.getByText("Aprovada")).toBeVisible();
    await manager.reload();
    await expect(
      manager.getByRole("heading", { name: title }).first(),
    ).toBeVisible();
    await expect(manager.getByText("Aprovada")).toBeVisible();
  } finally {
    await managerContext.close();
    await aceContext.close();
  }
});
