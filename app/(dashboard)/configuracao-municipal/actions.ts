"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { apiServerFetch } from "@/app/api/client";
import type { Role } from "@/app/api/contracts";

export type MunicipalWorkSchedule = {
  exibirDadosMoradorParaAce: boolean;
  mascararCpfParaAce: boolean;
  horarioInicio: string;
  horarioFim: string;
  diasPermitidos: string[];
  fusoHorario: string;
  vigenciaAtiva: boolean;
  excecoesAceIds: string[];
};

export type UpdateWorkScheduleResult =
  | { ok: true; configuration: MunicipalWorkSchedule }
  | { ok: false; message: string };

export async function updateMunicipalWorkSchedule(
  configuration: MunicipalWorkSchedule,
): Promise<UpdateWorkScheduleResult> {
  try {
    const identity = await apiServerFetch<{
      id: string;
      role: Role;
      municipalityId: string;
    }>("/v1/auth/me");
    if (identity.role !== "ADMIN") {
      return {
        ok: false,
        message: "Somente o administrador pode alterar o expediente municipal.",
      };
    }

    const saved = await apiServerFetch<MunicipalWorkSchedule>(
      "/v1/configuracao-municipal",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(configuration),
      },
    );

    revalidateTag(`vigia:${identity.municipalityId}`, "max");
    revalidatePath("/configuracao-municipal");
    revalidatePath("/visitas");
    revalidatePath("/visitas/[idImovel]", "page");
    return { ok: true, configuration: saved };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível salvar o expediente municipal.",
    };
  }
}
