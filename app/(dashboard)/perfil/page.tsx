import { redirect } from "next/navigation";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import { apiServices } from "@/app/api/services";
import { roles, type Role } from "@/app/shared/identidade/permissions";
import { ProfileEditor } from "@/components/identidade/profile-editor";

export const instant = false;

type CurrentIdentity = {
  id: string;
  name?: string;
  email: string;
  role: string;
  municipalityName?: string;
  avatarReference?: string | null;
};

export default async function ProfilePage() {
  let identity: CurrentIdentity;
  try {
    identity = await apiServerFetch<CurrentIdentity>("/v1/auth/me");
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fperfil&sessao=necessaria");
    throw error;
  }

  const initialRole = roles.includes(identity.role as Role)
    ? (identity.role as Role)
    : "GESTOR";
  const initialName =
    identity.name?.trim() ||
    identity.email
      .split("@")[0]
      ?.replace(/[._-]+/g, " ")
      .trim() ||
    "Usuário";
  let municipalityName = identity.municipalityName;
  if (!municipalityName && initialRole === "ADMIN") {
    try {
      const context = await apiServices.municipalContext();
      municipalityName = context.municipio;
    } catch (error) {
      if (error instanceof ApiServerFetchError && error.status === 401)
        redirect("/login?redirect=%2Fperfil&sessao=necessaria");
      if (!(error instanceof ApiServerFetchError && error.status === 403))
        throw error;
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-primary">
          Conta institucional
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-950 sm:text-3xl">
          Meu perfil
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Atualize seus dados de acesso e confira o contexto da sessão atual.
        </p>
      </header>
      <ProfileEditor
        initialName={initialName}
        email={identity.email}
        initialRole={initialRole}
        municipalityName={municipalityName ?? "Instituição vinculada à sessão"}
        initialAvatarReference={identity.avatarReference ?? null}
      />
    </div>
  );
}
