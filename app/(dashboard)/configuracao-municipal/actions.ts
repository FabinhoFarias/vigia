"use server";

import { revalidatePath, updateTag } from "next/cache";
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

export type UpdateInstitutionalDomainResult =
  | { ok: true; appUrl: string }
  | { ok: false; message: string };

export type InstitutionalEmailConfigurationInput = {
  senderName: string;
  senderEmail: string;
  providerSecret?: string;
  brandName: string;
  brandColor: string;
  appUrl: string;
};

export async function createInstitutionalEmailConfiguration(
  configuration: InstitutionalEmailConfigurationInput,
): Promise<UpdateInstitutionalDomainResult> {
  try {
    const identity = await apiServerFetch<{
      id: string;
      role: Role;
      municipalityId: string;
    }>("/v1/auth/me");
    if (identity.role !== "ADMIN")
      return {
        ok: false,
        message: "Somente ADMIN pode configurar a prefeitura.",
      };
    const parsedUrl = new URL(configuration.appUrl);
    if (!/^https?:$/.test(parsedUrl.protocol) || !parsedUrl.hostname)
      return { ok: false, message: "Informe uma URL HTTP ou HTTPS válida." };
    const appUrl = parsedUrl.toString().replace(/\/$/, "");
    await apiServerFetch<void>("/v1/configuracao-email", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...configuration, appUrl }),
    });
    updateTag(`vigia:${identity.municipalityId}`);
    revalidatePath("/configuracao-municipal");
    return { ok: true, appUrl };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível configurar o acesso institucional.",
    };
  }
}

export async function updateInstitutionalDomain(
  appUrl: string,
): Promise<UpdateInstitutionalDomainResult> {
  try {
    const identity = await apiServerFetch<{
      id: string;
      role: Role;
      municipalityId: string;
    }>("/v1/auth/me");
    if (identity.role !== "ADMIN")
      return { ok: false, message: "Somente ADMIN pode alterar o domínio." };
    const parsedUrl = new URL(appUrl);
    if (!/^https?:$/.test(parsedUrl.protocol) || !parsedUrl.hostname)
      return { ok: false, message: "Informe uma URL HTTP ou HTTPS válida." };
    const normalizedAppUrl = parsedUrl.toString().replace(/\/$/, "");
    await apiServerFetch<void>("/v1/configuracao-municipal/dominio", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appUrl: normalizedAppUrl }),
    });
    updateTag(`vigia:${identity.municipalityId}`);
    revalidatePath("/configuracao-municipal");
    return { ok: true, appUrl: normalizedAppUrl };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível salvar o domínio institucional.",
    };
  }
}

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

    updateTag(`vigia:${identity.municipalityId}`);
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
