import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { ApiServerFetchError } from "@/app/api/client";
import { apiServices } from "@/app/api/services";
import {
  sanitizeBrandPrimaryColor,
  userRoles,
  type Role,
} from "@/app/api/contracts";
import { DashboardShell } from "@/components/plataforma/dashboard-shell";

// O painel depende da API em tempo de requisição e não deve ser pré-renderizado.
export const instant = false;

function DashboardLoading() {
  return (
    <div
      role="status"
      aria-label="Carregando painel"
      className="min-h-[100dvh] bg-background-color"
    >
      <div className="h-16 border-b border-color-border bg-white sm:h-[8vh]" />
      <div className="p-4 sm:p-6">
        <div className="h-24 animate-pulse bg-slate-200" />
      </div>
    </div>
  );
}

async function AuthenticatedDashboard({ children }: { children: ReactNode }) {
  let identity: Awaited<ReturnType<typeof apiServices.currentUser>>;
  try {
    identity = await apiServices.currentUser();
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401) {
      redirect("/login");
    }
    throw error;
  }

  const initialRole = userRoles.includes(identity.role as Role)
    ? (identity.role as Role)
    : "GESTOR";
  const sessionIdentity = identity as typeof identity & {
    name?: string;
    municipalityName?: string;
    municipalityId?: string;
  };
  const userName =
    sessionIdentity.name?.trim() ||
    sessionIdentity.email
      .split("@")[0]
      ?.replace(/[._-]+/g, " ")
      .trim() ||
    "Usuário";
  let branding: Awaited<
    ReturnType<typeof apiServices.municipalBranding>
  >["branding"];
  try {
    ({ branding } = await apiServices.municipalBranding());
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login");
    throw error;
  }
  const persistedPrimaryColor = branding?.primaryColor;
  if (
    typeof persistedPrimaryColor !== "string" ||
    sanitizeBrandPrimaryColor(persistedPrimaryColor) !== persistedPrimaryColor
  ) {
    throw new Error("A prefeitura não possui cor de marca válida cadastrada.");
  }
  const brandPrimaryColor = sanitizeBrandPrimaryColor(persistedPrimaryColor);

  return (
    <DashboardShell
      initialRole={initialRole}
      userName={userName}
      userEmail={identity.email}
      municipalityName={sessionIdentity.municipalityName}
      municipalityId={sessionIdentity.municipalityId}
      brandPrimaryColor={brandPrimaryColor}
      allowDemoRoleSelection={process.env.API_DEMO_MODE === "true"}
    >
      {children}
    </DashboardShell>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="dashboard-layout">
      <Suspense fallback={<DashboardLoading />}>
        <AuthenticatedDashboard>{children}</AuthenticatedDashboard>
      </Suspense>
    </div>
  );
}
