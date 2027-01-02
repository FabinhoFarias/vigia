import Image from "next/image";
import { Camera } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { OperationalSection } from "./shared";

export function AttachmentPanel({
  propertyId,
  visitId,
  createAttachment,
}: {
  propertyId: string;
  visitId?: string;
  createAttachment?: (
    visitId: string,
    input: {
      nome: string;
      tipoMime: "image/jpeg" | "image/png" | "image/webp";
      tamanhoBytes: number;
      descricao?: string;
    },
  ) => Promise<{ ok: boolean; message?: string }>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<"LOCAL" | "ENVIADO">("LOCAL");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const preview = useMemo(
    () => (file ? URL.createObjectURL(file) : ""),
    [file],
  );
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  return (
    <OperationalSection
      title="Evidências e anexos"
      description="A foto é opcional e não impede o salvamento da ficha básica."
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_220px]">
        <div>
          <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center hover:border-brand-primary hover:bg-brand-primary-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">
            <Camera className="h-6 w-6 text-brand-primary" aria-hidden="true" />
            <span className="mt-2 text-sm font-semibold text-slate-800">
              Tirar foto do imóvel
            </span>
            <span className="mt-1 text-xs text-slate-500">
              A câmera será aberta no celular · demonstração local
            </span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setStatus("LOCAL");
              }}
            />
          </label>
          {file && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700">{file.name}</span>
              <span
                className={`px-2 py-1 font-semibold ${status === "ENVIADO" ? "bg-brand-primary-soft text-brand-primary-ink" : "bg-amber-100 text-amber-900"}`}
              >
                {status === "ENVIADO"
                  ? "Metadados registrados"
                  : "Somente no aparelho"}
              </span>
            </div>
          )}
          {file && (
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!visitId || !createAttachment) {
                    setNotice(
                      "Registre uma visita antes de anexar uma evidência.",
                    );
                    return;
                  }
                  const mimeType = file.type as
                    | "image/jpeg"
                    | "image/png"
                    | "image/webp";
                  if (
                    !["image/jpeg", "image/png", "image/webp"].includes(
                      mimeType,
                    )
                  ) {
                    setNotice("Use uma imagem JPEG, PNG ou WebP.");
                    return;
                  }
                  setPending(true);
                  const result = await createAttachment(visitId, {
                    nome: file.name,
                    tipoMime: mimeType,
                    tamanhoBytes: file.size,
                  });
                  setPending(false);
                  if (!result.ok) {
                    setNotice(
                      result.message ?? "Não foi possível registrar o anexo.",
                    );
                    return;
                  }
                  setStatus("ENVIADO");
                  setNotice(
                    "Metadados do anexo registrados. O arquivo da foto continua apenas neste aparelho.",
                  );
                }}
                disabled={pending}
                className="min-h-10 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              >
                {pending ? "Registrando…" : "Registrar anexo"}
              </button>
              <button
                type="button"
                onClick={() => setFile(null)}
                className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Remover
              </button>
            </div>
          )}
          {notice && (
            <p role="status" className="mt-2 text-xs text-slate-700">
              {notice}
            </p>
          )}
        </div>
        <div className="relative min-h-40 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
          {preview ? (
            <Image
              src={preview}
              alt={`Pré-visualização do anexo do imóvel ${propertyId}`}
              fill
              unoptimized
              className="object-cover"
            />
          ) : (
            <div className="absolute inset-0 grid place-items-center p-4 text-center text-xs text-slate-500">
              A pré-visualização aparecerá aqui.
            </div>
          )}
        </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">
        Não fotografe moradores como comprovação padrão da visita. Os metadados
        do anexo são registrados; o conteúdo da imagem não é enviado pelo
        contrato HTTP atual.
      </p>
    </OperationalSection>
  );
}
