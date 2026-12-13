import type { FieldVisit } from "../domain/field-visit";

export interface VisitWriter {
  create(
    visit: FieldVisit,
    observations: ReadonlyArray<{ category: string; quantity: number }>,
  ): Promise<{ created: boolean; visitId: string }>;
}
