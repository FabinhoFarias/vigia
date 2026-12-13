import type { OperationalReadModelReader } from "../../application/operational-read-model";

/** Adaptador de leitura que recebe a consulta pronta na composição. */
export class CallbackOperationalReadModel<TFilters, TSnapshot>
  implements OperationalReadModelReader<TFilters, TSnapshot>
{
  constructor(
    private readonly query: (
      municipalityId: string,
      filters: TFilters,
    ) => Promise<TSnapshot>,
  ) {}

  execute(municipalityId: string, filters: TFilters): Promise<TSnapshot> {
    return this.query(municipalityId, filters);
  }
}
