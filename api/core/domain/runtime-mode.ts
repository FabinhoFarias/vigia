export function allowsDemoFallbacks(
  environment: Partial<NodeJS.ProcessEnv> = process.env,
) {
  return (
    environment.NODE_ENV === "test" ||
    (environment.NODE_ENV !== "production" &&
      environment.API_DEMO_MODE === "true")
  );
}
