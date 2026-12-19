import { redirect } from "next/navigation";
import { apiServerFetch } from "@/app/api/client";
import { userRoles, type Role } from "@/app/api/contracts";
import { apiServices } from "@/app/api/services";
import { ManualEntryWorkspace } from "@/components/digitacao/manual-entry-workspace";
import {
  canAccessPath,
  getRoleHomeRoute,
} from "@/app/shared/identidade/permissions";
import { createManualEntryAction } from "./actions";

export const instant = false;

export default async function ManualEntryPage() {
  const identity = await apiServices.currentUser();
  const role = userRoles.includes(identity.role as Role)
    ? (identity.role as Role)
    : "GESTOR";
  if (!canAccessPath(role, "/digitacao-fichas"))
    redirect(getRoleHomeRoute(role));

  const aceDirectory =
    role === "AGENTE_CAMPO"
      ? Promise.resolve([{ id: identity.id, nome: identity.email }])
      : apiServerFetch<unknown[]>("/v1/usuarios/aces");
  const [properties, aces, cycles, entries] = await Promise.all([
    apiServerFetch<unknown[]>("/v1/imoveis?limit=200"),
    aceDirectory,
    apiServerFetch<Array<{ id: string; inicio: string; status: string }>>(
      "/v1/planejamento/ciclos",
    ),
    apiServerFetch<unknown[]>("/v1/fichas-manuais").catch(() => []),
  ]);

  return (
    <ManualEntryWorkspace
      apiData={{ properties, aces, cycles, entries }}
      saveManualEntry={createManualEntryAction}
    />
  );
}
