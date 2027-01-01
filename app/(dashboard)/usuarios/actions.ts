"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import { redirect } from "next/navigation";
import type { OperationalFunction, Role } from "@/app/api/contracts";

export type CreateInstitutionalUserResult =
  | {
      ok: true;
      user: { id: string; name: string; email: string; role: Role };
      emailStatus: "ENVIADO" | "FALHOU";
    }
  | { ok: false; message: string };

function actionErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiServerFetchError && error.status === 401)
    redirect("/login?redirect=%2Fusuarios&sessao=expirada");
  const message = error instanceof Error ? error.message : fallback;
  if (!(error instanceof ApiServerFetchError)) return message;
  const diagnostic = error.diagnosticCode ? ` · ${error.diagnosticCode}` : "";
  return `${message} (HTTP ${error.status}${diagnostic})`;
}

export async function createInstitutionalUserAction(input: {
  name: string;
  email: string;
  role: Role;
  unitId: string;
  cpf?: string;
  operationalFunctions?: OperationalFunction[];
  mfaRequired?: boolean;
}): Promise<CreateInstitutionalUserResult> {
  try {
    const identity = await apiServerFetch<{
      id: string;
      role: Role;
      municipalityId: string;
    }>("/v1/auth/me");
    if (identity.role !== "ADMIN")
      return {
        ok: false,
        message: "Somente ADMIN pode cadastrar usuários institucionais.",
      };
    const created = await apiServerFetch<{
      id: string;
      name: string;
      email: string;
      role: Role;
      emailStatus: "ENVIADO" | "FALHOU";
    }>("/v1/usuarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/usuarios");
    return { ok: true, user: created, emailStatus: created.emailStatus };
  } catch (error) {
    return {
      ok: false,
      message: actionErrorMessage(error, "Não foi possível criar o usuário."),
    };
  }
}

export async function updateInstitutionalUserAction(
  userId: string,
  input: {
    name: string;
    email: string;
    role: Role;
    unitId: string;
    cpf?: string;
    operationalFunctions?: OperationalFunction[];
    mfaRequired?: boolean;
  },
): Promise<
  | {
      ok: true;
      user: {
        id: string;
        name: string;
        email: string;
        role: Role;
        cpf: string;
        operationalFunctions: OperationalFunction[];
        mfaEnabled: boolean;
      };
    }
  | { ok: false; message: string }
> {
  try {
    const identity = await apiServerFetch<{
      role: Role;
      municipalityId: string;
    }>("/v1/auth/me");
    if (identity.role !== "ADMIN")
      return {
        ok: false,
        message: "Somente ADMIN pode editar usuários institucionais.",
      };
    const user = await apiServerFetch<{
      id: string;
      name: string;
      email: string;
      role: Role;
      cpf: string;
      operationalFunctions: OperationalFunction[];
      mfaEnabled: boolean;
    }>(`/v1/usuarios/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/usuarios");
    return { ok: true, user };
  } catch (error) {
    return {
      ok: false,
      message: actionErrorMessage(error, "Não foi possível editar o usuário."),
    };
  }
}

export async function setInstitutionalUserStatusAction(
  userId: string,
  status: "ATIVO" | "INATIVO",
): Promise<{ ok: true; active: boolean } | { ok: false; message: string }> {
  try {
    const identity = await apiServerFetch<{
      role: Role;
      municipalityId: string;
    }>("/v1/auth/me");
    if (identity.role !== "ADMIN")
      return {
        ok: false,
        message: "Somente ADMIN pode alterar o status de usuários.",
      };
    const result = await apiServerFetch<{ id: string; active: boolean }>(
      `/v1/usuarios/${encodeURIComponent(userId)}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      },
    );
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/usuarios");
    return { ok: true, active: result.active };
  } catch (error) {
    return {
      ok: false,
      message: actionErrorMessage(
        error,
        "Não foi possível alterar o status do usuário.",
      ),
    };
  }
}

export async function reissueInstitutionalCredentialsAction(
  userId: string,
): Promise<{
  ok: boolean;
  emailStatus?: "ENVIADO" | "FALHOU";
  message?: string;
}> {
  try {
    const identity = await apiServerFetch<{
      role: Role;
      municipalityId: string;
    }>("/v1/auth/me");
    if (identity.role !== "ADMIN")
      return { ok: false, message: "Somente ADMIN pode reenviar credenciais." };
    const result = await apiServerFetch<{ emailStatus: "ENVIADO" | "FALHOU" }>(
      `/v1/usuarios/${encodeURIComponent(userId)}/credenciais-temporarias`,
      { method: "POST" },
    );
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/usuarios");
    return { ok: true, emailStatus: result.emailStatus };
  } catch (error) {
    return {
      ok: false,
      message: actionErrorMessage(
        error,
        "Não foi possível reenviar as credenciais.",
      ),
    };
  }
}
