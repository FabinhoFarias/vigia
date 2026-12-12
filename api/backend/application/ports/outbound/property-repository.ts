import type { Property } from "../../../domain/geography/property";

/** Porta de saída para consultar imóveis no escopo da prefeitura autorizada. */
export interface PropertyRepository {
  list(filters: {
    search?: string;
    block?: number;
    assignedAceId?: string;
    municipalityId: string;
  }): Promise<Property[]>;
  findById(id: string, municipalityId: string): Promise<Property | null>;
}
