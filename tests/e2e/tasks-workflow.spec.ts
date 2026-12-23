import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers/auth";

test("gestor cria tarefa, ACE envia para aprovação e gestor aprova", async ({
  browser,
}) => {
  const managerContext = await browser.newContext();
  const aceContext = await browser.newContext();
  const manager = await managerContext.newPage();
  const ace = await aceContext.newPage();
  const title = "Bloqueio de transmissão";
  const dueDate = "2026-12-29";

  try {
    await loginAs(manager, "GESTOR");
    await manager.goto("/atividades-do-ciclo?ciclo=ciclo-2026-6");
    await manager.getByLabel("Título").selectOption({ label: title });
    await manager.getByLabel("Bairro ou território").selectOption({ index: 1 });
    await manager.getByRole("checkbox", { name: "João Pedro Alves" }).check();
    await manager.getByLabel("Prazo").fill(dueDate);
    await manager
      .getByLabel("Descrição")
      .fill("Conferir o retorno e atualizar o registro de campo.");
    await manager
      .getByRole("button", { name: "Adicionar ação e atribuir ao ACE" })
      .click();
    const createdTask = manager
      .getByRole("listitem")
      .filter({ hasText: dueDate })
      .first();
    await expect(createdTask).toBeVisible();

    await loginAs(ace, "AGENTE_CAMPO");
    await ace.goto("/atividades-do-ciclo?ciclo=ciclo-2026-6");
    const aceTask = ace
      .getByRole("listitem")
      .filter({ hasText: dueDate })
      .first();
    await expect(
      aceTask.getByRole("button", {
        name: "Marcar como feita (aguardando aprovação)",
      }),
    ).toBeVisible();
    await aceTask
      .getByRole("button", { name: "Marcar como feita (aguardando aprovação)" })
      .click();
    await expect(aceTask.getByText("Aguardando aprovação")).toBeVisible();
    await expect(
      ace.getByRole("button", { name: "Aprovar atividade" }),
    ).toHaveCount(0);

    await manager.goto("/atividades-do-ciclo?ciclo=ciclo-2026-6");
    const managerTask = manager
      .getByRole("listitem")
      .filter({ hasText: dueDate })
      .first();
    await expect(managerTask.getByText("Aguardando aprovação")).toBeVisible();
    await managerTask
      .getByRole("button", { name: "Aprovar atividade" })
      .click();
    await expect(managerTask.getByText("Aprovada")).toBeVisible();
    await manager.reload();
    const reloadedTask = manager
      .getByRole("listitem")
      .filter({ hasText: dueDate })
      .first();
    await expect(reloadedTask.getByText("Aprovada")).toBeVisible();
  } finally {
    await managerContext.close();
    await aceContext.close();
  }
});
