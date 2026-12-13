import type { PropertyRepository } from "./property-repository";
import type { GetPropertyPort } from "./property-queries";

export class GetPropertyUseCase implements GetPropertyPort {
  constructor(private readonly properties: PropertyRepository) {}

  execute(id: string, municipalityId: string) {
    return this.properties.findById(id, municipalityId);
  }
}
