"use server";

import { revalidatePath, updateTag } from "next/cache";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import { redirect } from "next/navigation";
import type {
  MunicipalAdminConfigurationInputDTO,
  Role,
} from "@/app/api/contracts";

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

export type MunicipalConfigurationInput = MunicipalAdminConfigurationInputDTO;

function actionErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiServerFetchError && error.status === 401)
    redirect("/login?redirect=%2Fconfiguracao-municipal&sessao=expirada");
  const message = error instanceof Error ? error.message : fallback;
  if (!(error instanceof ApiServerFetchError)) return message;
  const diagnostic = error.diagnosticCode ? ` · ${error.diagnosticCode}` : "";
  return `${message} (HTTP ${error.status}${diagnostic})`;
}

export type MunicipalConfigurationSavedData = {
  municipalityId: string;
  municipio: string;
  ibgeCode: string | null;
  state: string | null;
  status: string;
  secretariats: Array<{ id: string; name: string; active: boolean }>;
  units: MunicipalConfigurationInput["units"];
  modules: Array<{
    id: string;
    label: string;
    route: string;
    description: string;
    enabled: boolean;
  }>;
  branding: MunicipalConfigurationInput["branding"];
  parameters: MunicipalConfigurationInput["parameters"];
  catalogs: Array<{ name: string; version: string | null; items: number }>;
  territoryCount: number;
  productCount: number;
  residentPrivacy: MunicipalWorkSchedule | null;
  institutionalAppUrl: string | null;
  origem: string;
};

export type UpdateMunicipalConfigurationResult =
  | { ok: true; configuration: MunicipalConfigurationSavedData }
  | { ok: false; message: string };

export async function updateMunicipalConfiguration(
  configuration: MunicipalConfigurationInput,
): Promise<UpdateMunicipalConfigurationResult> {
  try {
    const identity = await apiServerFetch<{
      id: string;
      role: Role;
      municipalityId: string;
    }>("/v1/auth/me");
    if (identity.role !== "ADMIN")
      return { ok: false, message: "Somente ADMIN pode alterar a prefeitura." };
    const saved = await apiServerFetch<MunicipalConfigurationSavedData>(
      "/v1/configuracao-municipal",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(configuration),
      },
    );
    updateTag(`vigia:${identity.municipalityId}`);
    for (const route of [
      "/configuracao-municipal",
      "/painel",
      "/visitas",
      "/usuarios",
      "/laboratorio",
      "/estoque",
      "/mapas",
      "/saneamento",
      "/atividades-do-ciclo",
      "/conferencia-territorial",
    ])
      revalidatePath(route);
    return { ok: true, configuration: saved };
  } catch (error) {
    return {
      ok: false,
      message: actionErrorMessage(
        error,
        "Não foi possível salvar a configuração municipal.",
      ),
    };
  }
}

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
      message: actionErrorMessage(
        error,
        "Não foi possível configurar o acesso institucional.",
      ),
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
      message: actionErrorMessage(
        error,
        "Não foi possível salvar o domínio institucional.",
      ),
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
      message: actionErrorMessage(
        error,
        "Não foi possível salvar o expediente municipal.",
      ),
    };
  }
}
