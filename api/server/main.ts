import "./load-environment";
import { buildHostWithPlugins } from "../hosts/full-platform";
import {
  createHybridApiRuntime,
  mockApiPlugin,
} from "../hosts/api-dependencies";
import { assertResidentDataProtectionKeyConfigured } from "../core/adapters/security/field-cipher";
import { hasRuntimeDatabaseConnection } from "./module-driver-config";

const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);

async function iniciarApi() {
  if (!Number.isInteger(port) || port < 1 || port > 65_535)
    throw new Error("PORT deve ser um inteiro entre 1 e 65535.");
  if (
    process.env.NODE_ENV === "production" &&
    (process.env.API_JWT_SECRET?.length ?? 0) < 32
  )
    throw new Error(
      "API_JWT_SECRET deve ter pelo menos 32 caracteres em produção.",
    );
  assertResidentDataProtectionKeyConfigured();
  if (!hasRuntimeDatabaseConnection()) {
    console.info(
      "Nenhuma URL de banco de runtime configurada; API iniciará com adapters mock.",
    );
  }
  const app = await createHybridApiRuntime(() =>
    buildHostWithPlugins([mockApiPlugin]),
  );
  await app.listen({ port, host: "0.0.0.0" });
  console.log(`API pronta na porta ${port}`);

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.info(`API encerrando após ${signal}.`);
    const timeout = setTimeout(() => {
      console.error("Prazo de encerramento da API excedido.");
      process.exit(1);
    }, 15_000);
    timeout.unref();
    void app
      .close()
      .then(() => {
        clearTimeout(timeout);
        console.info("API encerrada com conexões drenadas.");
      })
      .catch((error: unknown) => {
        clearTimeout(timeout);
        console.error("Falha ao encerrar a API.", error);
        process.exitCode = 1;
      });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

void iniciarApi();
