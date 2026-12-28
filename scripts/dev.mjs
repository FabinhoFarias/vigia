import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const requireFromApi = createRequire(
  path.join(projectRoot, "api", "package.json"),
);
const dotenv = requireFromApi("dotenv");

// Carrega o mesmo conjunto local usado pelos comandos individuais. dotenv não
// sobrescreve variáveis já recebidas do shell, e .env.local tem precedência
// sobre .env por ser carregado primeiro.
dotenv.config({ path: path.join(projectRoot, ".env.local") });
dotenv.config({ path: path.join(projectRoot, ".env") });

// Add the local database CA before child Node processes start. An explicit
// shell-provided NODE_EXTRA_CA_CERTS keeps precedence over this local default.
const localDatabaseCa = path.join(
  projectRoot,
  ".local-certs",
  "supabase-test-ca.crt",
);
if (!process.env.NODE_EXTRA_CA_CERTS && existsSync(localDatabaseCa)) {
  process.env.NODE_EXTRA_CA_CERTS = localDatabaseCa;
  process.stdout.write("[DEV] CA local do PostgreSQL habilitada.\n");
}

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const useColor = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const colors = {
  reset: "\u001b[0m",
  cyan: "\u001b[36m",
  green: "\u001b[32m",
  magenta: "\u001b[35m",
  red: "\u001b[31m",
  yellow: "\u001b[33m",
};

const services = [];
const apiPort = Number(process.env.API_PORT ?? 4000);
const apiHealthUrl = `http://127.0.0.1:${apiPort}/health`;

function label(service) {
  const prefix = `[${service.name}]`;
  return useColor ? `${service.color}${prefix}${colors.reset}` : prefix;
}

function formatApiLine(line) {
  try {
    const event = JSON.parse(line);
    if (event.event === "api_access") {
      const duration = `${event.durationMs} ms`;
      const role = event.role ? ` · ${event.role}` : "";
      const municipality = event.municipalityId
        ? ` · ${event.municipalityId}`
        : "";
      return `${event.method} ${event.route} → ${event.status} · ${duration}${role}${municipality}`;
    }
    if (event.event?.startsWith("identity_")) {
      const status = event.status ? ` · HTTP ${event.status}` : "";
      const municipality = event.municipalityId
        ? ` · ${event.municipalityId}`
        : "";
      const outcome =
        event.outcome === "success"
          ? "sucesso"
          : event.outcome === "limited"
            ? "bloqueado por limite"
            : "negado";
      return `Autenticação ${outcome}${status}${municipality}`;
    }
  } catch {
    // Mantém mensagens comuns da API sem alteração.
  }
  return line
    .replace(/^\s*VIGIA\+ API disponível em /, "Disponível em ")
    .replace(/^\s*API pronta em /, "Disponível em ");
}

function formatLine(service, rawLine) {
  const line = rawLine.trim();
  if (!line) return null;
  if (service.name === "API") return formatApiLine(line);
  if (service.name === "DER" && line.startsWith("Serving HTTP on")) {
    return "Servidor HTTP disponível em http://localhost:4173";
  }
  return line;
}

function forwardOutput(service, stream, destination) {
  let pending = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = formatLine(service, rawLine);
      if (line) destination.write(`${label(service)} ${line}\n`);
    }
  });
  stream.on("end", () => {
    const line = formatLine(service, pending);
    if (line) destination.write(`${label(service)} ${line}\n`);
  });
}

function startService(name, color, command, args, options = {}) {
  const child = spawn(command, args, {
    stdio: ["inherit", "pipe", "pipe"],
    ...options,
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", ...options.env },
  });
  const service = { name, color, child };
  services.push(service);
  forwardOutput(service, child.stdout, process.stdout);
  forwardOutput(service, child.stderr, process.stderr);
  child.on("error", (error) => {
    process.stderr.write(
      `${label(service)} Falha ao iniciar: ${error.message}\n`,
    );
    stop(1);
  });
  child.on("exit", (code, signal) => {
    if (!stopping && code !== 0) {
      const reason = signal ?? `código ${code}`;
      process.stderr.write(
        `${label(service)} Encerrou inesperadamente (${reason}).\n`,
      );
      stop(code ?? 1);
    }
  });
  return service;
}

async function waitForApi(service, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (service.child.exitCode !== null) {
      throw new Error("o processo da API encerrou antes de ficar disponível");
    }
    try {
      const response = await fetch(apiHealthUrl, {
        signal: AbortSignal.timeout(1_000),
        cache: "no-store",
      });
      if (response.ok) return;
    } catch {
      // A API ainda está inicializando; tenta novamente até o prazo terminar.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`a API não respondeu em ${apiHealthUrl} após 30 segundos`);
}

let stopping = false;
function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const { child } of services) {
    if (child.exitCode === null && !child.killed) child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(exitCode), 250);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

async function main() {
  process.stdout.write("VIGIA+ · iniciando API local…\n");
  const api = startService("API", colors.green, npmCommand, [
    "run",
    "--silent",
    "api:dev",
  ]);

  try {
    await waitForApi(api);
  } catch (error) {
    process.stderr.write(
      `${label(api)} ${error instanceof Error ? error.message : "falha no health check"}. Confira a porta ${apiPort} e o log de inicialização.\n`,
    );
    stop(1);
    return;
  }

  process.stdout.write(`${label(api)} Health check concluído.\n`);
  startService("WEB", colors.cyan, npmCommand, ["run", "--silent", "web:dev"]);
  startService(
    "DER",
    colors.magenta,
    process.execPath,
    ["scripts/der-server.mjs"],
    {
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  process.stdout.write(
    [
      "",
      "VIGIA+ · ambiente local",
      "────────────────────────────────────────",
      "WEB  http://localhost:3000",
      `API  http://localhost:${apiPort}`,
      "DER  http://localhost:4173/modelo_editor.html",
      "────────────────────────────────────────",
      "Pressione Ctrl+C para encerrar os serviços.",
      "",
    ].join("\n"),
  );
}

main().catch((error) => {
  process.stderr.write(
    `[DEV] Falha ao iniciar o ambiente: ${error instanceof Error ? error.message : "erro desconhecido"}\n`,
  );
  stop(1);
});
