import type {
  DomainEventBus,
  DomainEventHandler,
} from "../../application/domain-event-bus";
import type { DomainEvent } from "../../domain/domain-event";

/** Event bus local para testes e demonstração; handlers recebem cópias isoladas. */
export class InMemoryDomainEventBus implements DomainEventBus {
  private readonly handlers = new Map<string, Set<DomainEventHandler>>();

  subscribe(eventName: string, handler: DomainEventHandler): () => void {
    const subscriptions = this.handlers.get(eventName) ?? new Set();
    subscriptions.add(handler);
    this.handlers.set(eventName, subscriptions);
    return () => {
      subscriptions.delete(handler);
      if (subscriptions.size === 0) this.handlers.delete(eventName);
    };
  }

  async publish(event: DomainEvent): Promise<void> {
    const subscriptions = [
      ...(this.handlers.get(event.eventName) ?? []),
      ...(this.handlers.get("*") ?? []),
    ];
    for (const handler of subscriptions) {
      await handler(structuredClone(event));
    }
  }
}
