import { redirect } from "next/navigation";
import { apiServerFetch } from "@/app/api/client";
import { userRoles, type Role } from "@/app/api/contracts";
import { apiServices } from "@/app/api/services";
import { ConsolidatedReports } from "@/components/digitacao/consolidated-reports";
import { PageHeading } from "@/components/plataforma/dashboard-ui";
import {
  canAccessPath,
  getRoleHomeRoute,
} from "@/app/shared/identidade/permissions";
import { generateConsolidatedReport } from "./actions";

export const instant = false;

export default async function ReportsReviewPage() {
  const identity = await apiServices.currentUser();
  const role = userRoles.includes(identity.role as Role)
    ? (identity.role as Role)
    : "GESTOR";
  if (!canAccessPath(role, "/relatorios-conferencia"))
    redirect(getRoleHomeRoute(role));

  const [aces, configuration] = await Promise.all([
    apiServerFetch<unknown[]>("/v1/usuarios/aces"),
    apiServices.municipalConfiguration().catch(() => null),
  ]);
  const primaryColor =
    (configuration as { branding?: { primaryColor?: string } } | null)?.branding
      ?.primaryColor ?? "#006b4f";
  let initialReport: unknown;
  let initialReportUnavailable = false;
  try {
    initialReport = await apiServices.reportForPeriod("SEMANA", "2026-W47");
  } catch {
    initialReportUnavailable = true;
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeading
        eyebrow="Gestão da produção"
        title="Relatórios e conferência"
        description="Consulte os consolidados por período e registre a trilha simulada de revisão, devolução, correção e fechamento."
      />
      <ConsolidatedReports
        initialReport={initialReport}
        initialUnavailable={initialReportUnavailable}
        aces={aces}
        primaryColor={primaryColor}
        reviewer={
          role === "EPIDEMIOLOGISTA"
            ? "Epidemiologista (simulado)"
            : role === "ADMIN"
              ? "Administrador (simulado)"
              : "Gestor (simulado)"
        }
        onGenerate={generateConsolidatedReport}
      />
    </div>
  );
}
