function positiveInteger(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1)
    throw new Error("Limite de requisições deve ser um inteiro positivo.");
  return parsed;
}

export function resolveGlobalRequestLimit(environment: NodeJS.ProcessEnv) {
  const localE2eRuntime =
    environment.NODE_ENV !== "production" &&
    environment.E2E_LOCAL_TESTS === "true";
  const fallback =
    environment.NODE_ENV === "test" || localE2eRuntime ? 10_000 : 120;
  return positiveInteger(
    environment.API_GLOBAL_RATE_LIMIT_PER_MINUTE,
    fallback,
  );
}

export function resolveMutationRequestLimit(environment: NodeJS.ProcessEnv) {
  const localE2eRuntime =
    environment.NODE_ENV !== "production" &&
    environment.E2E_LOCAL_TESTS === "true";
  const fallback =
    environment.NODE_ENV === "test" || localE2eRuntime ? 10_000 : 30;
  return positiveInteger(
    environment.API_MUTATION_RATE_LIMIT_PER_MINUTE,
    fallback,
  );
}

export function shouldSkipLoginRateLimit(environment: NodeJS.ProcessEnv) {
  return (
    environment.NODE_ENV === "test" ||
    (environment.NODE_ENV !== "production" &&
      environment.E2E_LOCAL_TESTS === "true")
  );
}
