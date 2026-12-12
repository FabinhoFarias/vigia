import type { PropertyRepository } from "../ports/outbound/property-repository";
import type { GetPropertyPort } from "../ports/inbound/property-queries";

export class GetPropertyUseCase implements GetPropertyPort {
  constructor(private readonly properties: PropertyRepository) {}

  execute(id: string, municipalityId: string) {
    return this.properties.findById(id, municipalityId);
  }
}
