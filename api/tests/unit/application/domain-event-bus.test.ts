import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryDomainEventBus } from "../../../core/adapters/mock/in-memory-domain-event-bus";

test("event bus publica cópias por nome e permite cancelar assinatura", async () => {
  const bus = new InMemoryDomainEventBus();
  const vistos: string[] = [];
  const event = {
    eventId: "event-1",
    eventName: "AmostraColetadaEvent",
    occurredAt: "2026-12-13T10:00:00.000Z",
    plataformaId: "plataforma-vigia",
    prefeituraId: "lagoa-de-itaenga",
    payload: { codigo: "AM-1" },
  };
  const unsubscribe = bus.subscribe(
    "AmostraColetadaEvent",
    async (received) => {
      received.payload.codigo = "alterado-pelo-handler";
      vistos.push(String(received.payload.codigo));
    },
  );
  await bus.publish(event);
  unsubscribe();
  await bus.publish(event);

  assert.deepEqual(vistos, ["alterado-pelo-handler"]);
  assert.equal(event.payload.codigo, "AM-1");
});

test("event bus publica eventos para observadores globais e por tipo", async () => {
  const bus = new InMemoryDomainEventBus();
  const vistos: string[] = [];
  bus.subscribe("*", (event) => void vistos.push(`*:${event.eventName}`));
  bus.subscribe(
    "ResultadoAnalisePublicadoEvent",
    (event) => void vistos.push(`tipo:${event.eventName}`),
  );

  await bus.publish({
    eventId: "event-2",
    eventName: "ResultadoAnalisePublicadoEvent",
    occurredAt: "2026-12-13T10:00:00.000Z",
    plataformaId: "plataforma-vigia",
    prefeituraId: "lagoa-de-itaenga",
    payload: { resultado: "POSITIVO" },
  });

  assert.deepEqual(vistos, [
    "tipo:ResultadoAnalisePublicadoEvent",
    "*:ResultadoAnalisePublicadoEvent",
  ]);
});
