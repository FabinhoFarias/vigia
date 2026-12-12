import type { PropertyRepository } from "../../../application/ports/outbound/property-repository";
import {
  Property,
  type PropertyRecord,
} from "../../../domain/geography/property";
import { properties } from "../../../../database/mock/data/properties";

function adicionarCoordenadasDemonstrativas(
  property: PropertyRecord,
): PropertyRecord {
  const number = Number(property.number.replace(/\D/g, "")) || 1;
  const recife = property.municipalityId === "recife";
  return {
    ...property,
    latitude: (recife ? -8.11 : -7.95) + ((number * 11) % 140) / 10000,
    longitude: (recife ? -34.96 : -35.31) + ((number * 7) % 190) / 10000,
    pontoMapa: {
      x: 8 + ((number * 37) % 840) / 10,
      y: 8 + ((number * 53) % 840) / 10,
    },
  };
}

/** Adaptador mock da porta de imóveis. Toda consulta respeita o tenant. */
export class MockPropertyRepository implements PropertyRepository {
  async list(filters: {
    search?: string;
    block?: number;
    assignedAceId?: string;
    municipalityId: string;
  }): Promise<Property[]> {
    const search = filters.search?.trim().toLocaleLowerCase("pt-BR");
    return properties
      .filter((property) => {
        if (property.municipalityId !== filters.municipalityId) return false;
        if (filters.block !== undefined && property.block !== filters.block)
          return false;
        if (
          filters.assignedAceId &&
          property.assignedAceId !== filters.assignedAceId
        )
          return false;
        if (!search) return true;
        return [property.number, property.street, String(property.block)].some(
          (value) => value.toLocaleLowerCase("pt-BR").includes(search),
        );
      })
      .map((property) =>
        Property.rehydrate(adicionarCoordenadasDemonstrativas(property)),
      );
  }

  async findById(id: string, municipalityId: string) {
    const property = properties.find(
      (property) =>
        property.id === id && property.municipalityId === municipalityId,
    );
    return property
      ? Property.rehydrate(adicionarCoordenadasDemonstrativas(property))
      : null;
  }
}
