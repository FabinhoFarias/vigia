import { Suspense } from "react";
import { LoginForm } from "@/components/identidade/login-form";

export default function LoginPage() {
  const hasDatabaseConfiguration = Boolean(
    process.env.POSTGRES_PRISMA_URL ||
      process.env.POSTGRES_URL ||
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL_NON_POOLING,
  );
  const allowDemoRoleSelection =
    process.env.NODE_ENV !== "production" &&
    process.env.API_DEMO_MODE === "true" &&
    (!hasDatabaseConfiguration || process.env.E2E_LOCAL_TESTS === "true");
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10" />
      }
    >
      <LoginForm allowDemoRoleSelection={allowDemoRoleSelection} />
    </Suspense>
  );
}
