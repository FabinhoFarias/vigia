import {
  CheckCircle2,
  Clock3,
  ShieldAlert,
  Upload,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import { OperationalSection } from "./shared";
import type { DemoSyncStatus } from "./types";
import { useState } from "react";

const presentation: Record<
  DemoSyncStatus,
  { label: string; description: string; style: string; icon: typeof Wifi }
> = {
  PENDENTE: {
    label: "Pendente",
    description: "A ficha ainda não foi marcada como sincronizada pela API.",
    style: "border-amber-300 bg-amber-50 text-amber-900",
    icon: Clock3,
  },
  ENVIANDO: {
    label: "Enviando",
    description: "A operação está em transmissão.",
    style: "border-blue-300 bg-blue-50 text-blue-900",
    icon: Upload,
  },
  SINCRONIZADO: {
    label: "Sincronizado",
    description: "Operação recebida pela API sem pendências.",
    style: "border-brand-primary bg-brand-primary-soft text-brand-primary-ink",
    icon: CheckCircle2,
  },
  REJEITADO: {
    label: "Rejeitado",
    description: "O envio exige correção antes de uma nova tentativa.",
    style: "border-red-300 bg-red-50 text-red-900",
    icon: XCircle,
  },
  CONFLITO: {
    label: "Conflito",
    description: "Existe outra versão fictícia aguardando conferência.",
    style: "border-violet-300 bg-violet-50 text-violet-900",
    icon: ShieldAlert,
  },
};

export function SyncPanel({
  status,
  visitId,
  cycleId,
  synchronize,
}: {
  status: DemoSyncStatus;
  visitId?: string;
  cycleId?: string;
  synchronize?: (input: {
    operationUuid: string;
    tipo: string;
    entidade: string;
    registroId: string;
    cicloId: string;
    payload: Record<string, unknown>;
    status: "SINCRONIZADO";
  }) => Promise<{ ok: boolean; message?: string }>;
}) {
  const [currentStatus, setCurrentStatus] = useState(status);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const current = presentation[currentStatus];
  const Icon = current.icon;
  return (
    <OperationalSection
      title="Sincronização da ficha"
      description="Envie à API o estado de sincronização desta visita."
    >
      <div className={`flex items-start gap-3 border p-3 ${current.style}`}>
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-bold">{current.label}</p>
          <p className="mt-1 text-xs leading-5">{current.description}</p>
        </div>
      </div>
      <button
        type="button"
        disabled={pending || !visitId || !cycleId || !synchronize}
        onClick={async () => {
          setPending(true);
          setMessage("");
          const result = await synchronize!({
            operationUuid: `visit-sync:${visitId}:${cycleId}`,
            tipo: "VISITA",
            entidade: "VISITA",
            registroId: visitId!,
            cicloId: cycleId!,
            payload: { visitId },
            status: "SINCRONIZADO",
          });
          setPending(false);
          if (!result.ok)
            setMessage(result.message ?? "Não foi possível sincronizar.");
          else {
            setCurrentStatus("SINCRONIZADO");
            setMessage("Operação registrada pela API.");
          }
        }}
        className="mt-4 min-h-10 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
      >
        {pending ? "Sincronizando…" : "Sincronizar ficha"}
      </button>
      {message && (
        <p role="status" className="mt-2 text-xs text-slate-600">
          {message}
        </p>
      )}
      <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
        {currentStatus === "PENDENTE" ? (
          <WifiOff className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Wifi className="h-4 w-4" aria-hidden="true" />
        )}
        {visitId
          ? "A operação fica registrada no serviço de sincronização da prefeitura."
          : "Registre a visita antes de sincronizar."}
      </p>
    </OperationalSection>
  );
}
