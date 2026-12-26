"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { apiServerFetch } from "@/app/api/client";
import type { Role } from "@/app/shared/identidade/permissions";

export type CreateInstitutionalUserResult =
  | {
      ok: true;
      user: { id: string; name: string; email: string; role: Role };
      emailStatus: "ENVIADO" | "FALHOU";
    }
  | { ok: false; message: string };

export async function createInstitutionalUserAction(input: {
  name: string;
  email: string;
  role: Role;
  unitId: string;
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
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível criar o usuário.",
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
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível reenviar as credenciais.",
    };
  }
}
