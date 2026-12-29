import { UsersDashboard } from "@/components/identidade/users-dashboard";
import { apiServerFetch } from "@/app/api/client";
import type { UserAccount } from "@/app/api/contracts";

export const instant = false;

type ApiUser = Omit<UserAccount, "status" | "role" | "operationalFunctions"> & {
  status: string;
  role: string;
  operationalFunctions?: string[];
};

export default async function UsersPage() {
  const users = await apiServerFetch<ApiUser[]>("/v1/usuarios");
  const configuration = await apiServerFetch<{
    municipio: string;
    state: string | null;
    secretariats?: Array<{ name: string }>;
    units?: Array<{ id: string; name: string; secretariaId: string }>;
  }>("/v1/configuracao-municipal");
  const normalized = users.map((user) => ({
    ...user,
    status: user.status === "ATIVO" ? "Ativo" : "Inativo",
  })) as UserAccount[];
  return (
    <UsersDashboard
      initialUsers={normalized}
      municipalityName={configuration.municipio}
      municipalityState={configuration.state ?? "UF não cadastrada"}
      unitOptions={configuration.units ?? []}
    />
  );
}
