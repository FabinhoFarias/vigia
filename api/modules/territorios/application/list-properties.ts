import type { PropertyRepository } from "./property-repository";
import type { ListPropertiesPort } from "./property-queries";

export class ListPropertiesUseCase implements ListPropertiesPort {
  constructor(private readonly properties: PropertyRepository) {}

  execute(query: Parameters<ListPropertiesPort["execute"]>[0]) {
    return this.properties.list(query);
  }
}
