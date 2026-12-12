import type { Property } from "../../../domain/geography/property";

export interface ListPropertiesQuery {
  search?: string;
  block?: number;
  assignedAceId?: string;
  municipalityId: string;
}

/** Porta de entrada para listar imóveis no escopo municipal autorizado. */
export interface ListPropertiesPort {
  execute(query: ListPropertiesQuery): Promise<Property[]>;
}

/** Porta de entrada para consultar um imóvel no escopo municipal autorizado. */
export interface GetPropertyPort {
  execute(id: string, municipalityId: string): Promise<Property | null>;
}
