import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { CycleRecord } from "../../domain/cycle";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };

export class RelationalMockPlanningCycleRepository {
  constructor(private readonly database: InMemoryMockDatabase) {}

  async listCycles(municipalityId: string): Promise<readonly CycleRecord[]> {
    return this.database.relational
      .findMany<Row>("ciclo", municipalityId)
      .map((row) => ({
        id: row.id,
        municipalityId: row.prefeitura_id,
        nome: String(row.nome ?? ""),
        inicio: String(row.periodo_inicio ?? ""),
        fim: String(row.periodo_fim ?? ""),
        atividades: Array.isArray(row.atividades)
          ? (row.atividades as string[])
          : [],
        status:
          row.status === "ATIVO" || row.status === "ENCERRADO"
            ? row.status
            : "PLANEJADO",
      }));
  }

  async ensureCyclesForYear(
    municipalityId: string,
    year: number,
  ): Promise<readonly CycleRecord[]> {
    const periods = [
      [1, "janeiro–fevereiro", "01-01", `02-${new Date(year, 2, 0).getDate()}`],
      [2, "março–abril", "03-01", "04-30"],
      [3, "maio–junho", "05-01", "06-30"],
      [4, "julho–agosto", "07-01", "08-31"],
      [5, "setembro–outubro", "09-01", "10-31"],
      [6, "novembro–dezembro", "11-01", "12-31"],
    ] as const;
    const today = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Recife",
    }).format(new Date());
    await this.database.relational.execute(async () => {
      const existing = await this.listCycles(municipalityId);
      for (const [number, label, start, end] of periods) {
        const inicio = `${year}-${start}`;
        if (existing.some((cycle) => cycle.inicio === inicio)) continue;
        const fim = `${year}-${end}`;
        const status =
          today >= inicio && today <= fim
            ? "ATIVO"
            : today > fim
              ? "ENCERRADO"
              : "PLANEJADO";
        this.database.relational.insert("ciclo", municipalityId, {
          id: `${municipalityId}-ciclo-${year}-${number}`,
          prefeitura_id: municipalityId,
          nome: `${label} / ${year}`,
          periodo_inicio: inicio,
          periodo_fim: fim,
          atividades: [],
          status,
        });
      }
    });
    return (await this.listCycles(municipalityId))
      .filter((cycle) => cycle.inicio.startsWith(`${year}-`))
      .sort((a, b) => a.inicio.localeCompare(b.inicio));
  }
}
