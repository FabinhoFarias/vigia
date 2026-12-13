/** Evento de domínio transportado entre frentes sem acoplamento direto. */
export interface DomainEvent<
  TPayload extends Record<string, unknown> = Record<string, unknown>,
> {
  eventId: string;
  eventName: string;
  occurredAt: string;
  plataformaId: string;
  prefeituraId: string;
  payload: TPayload;
}
