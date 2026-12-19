import { notFound } from "next/navigation";
import { PropertyVisitForm } from "@/components/visitas/property-visit-form";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import type { SectorPropertyDTO } from "@/app/api/contracts";
import { saveVisitThroughApi } from "../actions";
import {
  createVisitAttachmentAction,
  createVisitOccurrenceAction,
  createVisitReturnAction,
  synchronizeVisitAction,
} from "../actions";

// A ficha depende do imóvel e do ciclo definidos na URL.
export const instant = false;

export default async function PropertyVisitPage({
  params,
  searchParams,
}: {
  params: Promise<{ idImovel: string }>;
  searchParams: Promise<{ ciclo?: string }>;
}) {
  const [{ idImovel }, query, stock, cycles] = await Promise.all([
    params,
    searchParams,
    apiServerFetch<unknown[]>("/v1/estoque").catch((error: unknown) => {
      // ACE não tem permissão de leitura do estoque; a ficha continua utilizável
      // sem opções de insumo, e a API segue validando qualquer aplicação enviada.
      if (error instanceof ApiServerFetchError && error.status === 403)
        return [];
      throw error;
    }),
    apiServerFetch<
      Array<{ id: string; inicio: string; fim: string; status: string }>
    >("/v1/planejamento/ciclos"),
  ]);
  let property: SectorPropertyDTO;
  try {
    property = await apiServerFetch<SectorPropertyDTO>(
      `/v1/imoveis/${idImovel}`,
    );
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 404)
      notFound();
    throw error;
  }
  const activeCycle = cycles.find((item) => item.status === "ATIVO");
  const activeStart = activeCycle?.inicio
    ? new Date(`${activeCycle.inicio}T12:00:00`)
    : new Date();
  const currentCycleKey = `${activeStart.getFullYear()}-${Math.floor(activeStart.getMonth() / 2) + 1}`;
  const cycle = query.ciclo ?? currentCycleKey;
  const [cycleYear, cycleNumber] = cycle.split("-").map(Number);
  const cycleRecord = cycles.find((item) => {
    const start = new Date(`${item.inicio}T12:00:00`);
    return (
      start.getFullYear() === cycleYear &&
      Math.floor(start.getMonth() / 2) + 1 === cycleNumber
    );
  });
  if (!cycleRecord) notFound();
  const synchronization = await apiServerFetch<
    Array<{ registroId?: string; status?: string }>
  >("/v1/sincronizacao").catch(() => []);
  const currentSync = property.ultimaVisita
    ? synchronization.find(
        (item) => item.registroId === property.ultimaVisita?.id,
      )
    : undefined;
  const saveVisit = saveVisitThroughApi.bind(
    null,
    idImovel,
    cycleRecord.id,
    cycle,
  );
  return (
    <PropertyVisitForm
      property={property}
      cycle={cycle}
      cycleId={cycleRecord.id}
      saveVisit={saveVisit}
      stockItems={stock}
      initialSyncStatus={
        currentSync?.status === "CONFLITO" ||
        currentSync?.status === "REJEITADO" ||
        currentSync?.status === "ENVIANDO" ||
        currentSync?.status === "SINCRONIZADO"
          ? currentSync.status
          : "PENDENTE"
      }
      operationActions={{
        createOccurrence: createVisitOccurrenceAction,
        createAttachment: createVisitAttachmentAction,
        createReturn: createVisitReturnAction,
        synchronize: synchronizeVisitAction,
      }}
    />
  );
}
