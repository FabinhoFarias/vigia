import { DomainError } from "./domain-error";

/** Base de identidade e igualdade para entidades do domínio. */
export abstract class Entity<TId extends string> {
  protected constructor(readonly id: TId) {
    if (!id.trim())
      throw new DomainError("O identificador é obrigatório.", "ID_REQUIRED");
  }

  equals(other: Entity<TId> | null | undefined): boolean {
    return Boolean(
      other && this.id === other.id && this.constructor === other.constructor,
    );
  }
}

/** Entidade que controla invariantes de um agregado e sua consistência. */
export abstract class AggregateRoot<TId extends string> extends Entity<TId> {}
