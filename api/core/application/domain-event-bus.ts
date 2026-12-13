import type { DomainEvent } from "../domain/domain-event";

export type DomainEventHandler = (event: DomainEvent) => void | Promise<void>;

/** Porta de publicação interna; módulos dependem do contrato, não do adapter. */
export interface DomainEventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe(eventName: string, handler: DomainEventHandler): () => void;
}
