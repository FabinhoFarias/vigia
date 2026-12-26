import dotenv from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

type ApiEnvironmentProfile = "local" | "production";

function projectRootDirectory() {
  const candidates = [
    path.resolve(__dirname, "../.."),
    path.resolve(__dirname, "../../.."),
    process.cwd(),
  ];

  for (const directory of candidates) {
    const packagePath = path.join(directory, "package.json");
    if (!existsSync(packagePath)) continue;

    const packageJson = JSON.parse(readFileSync(packagePath, "utf8")) as {
      name?: string;
    };
    if (packageJson.name === "vigia-plus") return directory;
  }
  return undefined;
}

export function loadApiEnvironment(
  profile: ApiEnvironmentProfile = process.env.NODE_ENV === "production"
    ? "production"
    : "local",
) {
  const root = projectRootDirectory();
  const profileFile =
    profile === "production" ? ".env.production" : ".env.local";

  // O ambiente do processo (CI, container ou plataforma) tem prioridade,
  // depois o arquivo específico do perfil e por último os valores comuns.
  if (root) {
    dotenv.config({ path: path.join(root, profileFile) });
    dotenv.config({ path: path.join(root, ".env") });
  }

  // Não conecte testes locais ao banco externo apenas porque POSTGRES_URL está
  // em .env.local. O runtime normaliza as URLs; testes de banco exigem
  // DATABASE_URL explícita e continuam recebendo as URLs configuradas pelo CI.
  if (process.env.NODE_ENV !== "test") {
    process.env.DATABASE_URL ??=
      process.env.POSTGRES_URL ?? process.env.POSTGRES_URL_NON_POOLING;
    process.env.MIGRATION_DATABASE_URL ??= process.env.POSTGRES_URL_NON_POOLING;
  }

  if (!process.env.NODE_ENV) {
    const defaultNodeEnvironment =
      profile === "production" ? "production" : "development";
    Reflect.set(process.env, "NODE_ENV", defaultNodeEnvironment);
  }
}

loadApiEnvironment();
