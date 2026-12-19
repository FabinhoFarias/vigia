export type IdempotentOutcome = "created" | "replayed" | "conflict";

export type IdempotentResult<T> = {
  outcome: IdempotentOutcome;
  record: T;
};
