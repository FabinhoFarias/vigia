import { PrismaPlanningCycleRepository } from "../database/prisma-adapters/prisma-planning-cycle-repository";
import { closePrismaClient } from "../database/prisma/prisma-client";

function argumentsFrom(argv: string[]) {
  const municipalityIds: string[] = [];
  let year: number | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--prefeitura") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--"))
        throw new Error("Informe o identificador após --prefeitura.");
      municipalityIds.push(value);
      index += 1;
    } else if (argument === "--ano") {
      const value = Number(argv[index + 1]);
      if (!Number.isInteger(value) || value < 2000 || value > 2100)
        throw new Error("Informe um ano válido após --ano.");
      year = value;
      index += 1;
    } else {
      throw new Error("Argumento inválido para provisionamento de ciclos.");
    }
  }
  if (!municipalityIds.length)
    throw new Error("Informe ao menos uma prefeitura com --prefeitura.");
  return { municipalityIds: [...new Set(municipalityIds)], year };
}

async function main() {
  const input = argumentsFrom(process.argv.slice(2));
  const repository = new PrismaPlanningCycleRepository();
  let cycleCount = 0;
  for (const municipalityId of input.municipalityIds) {
    const year =
      input.year ??
      (await repository.resolveYearForMunicipality(municipalityId));
    cycleCount += (await repository.ensureCyclesForYear(municipalityId, year))
      .length;
  }
  process.stdout.write(
    JSON.stringify({
      municipalities: input.municipalityIds.length,
      cycleCount,
    }) + "\n",
  );
}

try {
  await main();
} catch {
  process.stderr.write("Falha ao provisionar ciclos de planejamento.\n");
  process.exitCode = 1;
} finally {
  await closePrismaClient();
}
