"use client";

import { useState } from "react";
import { HotspotWorkspace } from "@/components/operacao/hotspot-workspace";
import { GoogleMapViewport } from "@/components/operacao/google-map-viewport";
import { MapViewport } from "@/components/operacao/map-viewport";
import { PageHeading } from "@/components/plataforma/dashboard-ui";
import type { HotspotSnapshotDTO } from "@/app/api/contracts";

const hasGoogleMapsKey = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);

export function MapsWorkspace({ apiData: _apiData }: { apiData?: unknown }) {
  const data = _apiData as { cycles?: unknown; cicloId?: string } | undefined;
  const rawCycles = Array.isArray(data?.cycles)
    ? data.cycles
    : Array.isArray((data?.cycles as { data?: unknown[] } | undefined)?.data)
      ? (data?.cycles as { data: unknown[] }).data
      : [];
  const cycles = rawCycles
    .map((cycle) => cycle as { id?: string; nome?: string })
    .filter((cycle) => cycle.id);
  const apiHotspots = (
    _apiData as { hotspots?: HotspotSnapshotDTO } | undefined
  )?.hotspots;
  const apiProperties = Array.isArray(
    (_apiData as { properties?: unknown[] } | undefined)?.properties,
  )
    ? (_apiData as { properties: unknown[] }).properties
    : [];
  const properties = apiProperties.map((raw, index) => {
    const row = raw as Record<string, unknown>;
    return {
      id: String(row.id ?? `property-${index}`),
      codigoLocal: String(row.codigoLocal ?? row.id ?? index + 1),
      logradouro: String(row.logradouro ?? row.endereco ?? ""),
      numero: String(row.numero ?? ""),
      quarteirao: String(row.quarteirao ?? ""),
      sequenciaPercurso: Number(row.sequenciaPercurso ?? index + 1),
      pontoMapa: (row.pontoMapa as { x: number; y: number } | undefined) ?? {
        x: 0,
        y: 0,
      },
    };
  });
  const [layer, setLayer] = useState<"imoveis" | "hotspots">("imoveis");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = properties.find((property) => property.id === selectedId);

  return (
    <div className="min-w-0">
      <PageHeading
        eyebrow="Território · mapas"
        title="Mapas da operação"
        description="Consulte os imóveis, os setores censitários oficiais do IBGE e os hotspots informados pelos agentes. Os imóveis e hotspots são fictícios."
      />
      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <label
          htmlFor="map-cycle"
          className="text-sm font-semibold text-slate-700"
        >
          Ciclo operacional
        </label>
        <select
          id="map-cycle"
          name="cicloId"
          defaultValue={data?.cicloId ?? ""}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
          className="min-h-10 rounded-[var(--radius-default)] border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">Todos os ciclos</option>
          {cycles.map((cycle) => (
            <option key={cycle.id} value={cycle.id}>
              {cycle.nome ?? cycle.id}
            </option>
          ))}
        </select>
      </form>
      <div
        role="tablist"
        aria-label="Camadas do mapa"
        className="mb-4 grid grid-cols-2 gap-2 border-b border-slate-200 pb-3 sm:flex"
      >
        <button
          type="button"
          role="tab"
          aria-selected={layer === "imoveis"}
          onClick={() => setLayer("imoveis")}
          className={`min-h-10 min-w-0 rounded-[var(--radius-default)] px-3 text-sm font-semibold sm:px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${layer === "imoveis" ? "bg-brand-primary text-brand-primary-contrast" : "bg-white text-slate-700"}`}
        >
          Imóveis do setor
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={layer === "hotspots"}
          onClick={() => setLayer("hotspots")}
          className={`min-h-10 min-w-0 rounded-[var(--radius-default)] px-3 text-sm font-semibold sm:px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${layer === "hotspots" ? "bg-brand-primary text-brand-primary-contrast" : "bg-white text-slate-700"}`}
        >
          Hotspots
        </button>
      </div>
      {layer === "hotspots" ? (
        <HotspotWorkspace apiData={apiHotspots} />
      ) : (
        <section className="min-w-0 overflow-hidden rounded-[var(--radius-default)] border border-slate-200 bg-white p-2 sm:p-4">
          <MapViewport
            label="Mapa integrado dos imóveis e bairros"
            className="bg-[#e8f0eb] sm:aspect-[16/9]"
          >
            {hasGoogleMapsKey ? <GoogleMapViewport /> : null}
            <svg
              className={`${hasGoogleMapsKey ? "hidden" : "absolute"} inset-0 h-full w-full`}
              viewBox="0 0 800 500"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
            >
              <rect width="800" height="500" fill="#e8f0eb" />
              <path
                d="M-20 142L820 101M-20 340L820 382M229-20L270 530M560-20L521 530"
                stroke="white"
                strokeWidth="27"
              />
              <path
                d="M-20 142L820 101M-20 340L820 382M229-20L270 530M560-20L521 530"
                stroke="#b8c9bd"
                strokeWidth="2"
              />
            </svg>
            {!hasGoogleMapsKey &&
              properties.map((property) => (
                <button
                  key={property.id}
                  type="button"
                  title={`${property.logradouro}, ${property.numero}`}
                  aria-label={`Imóvel ${property.codigoLocal}: ${property.logradouro}, ${property.numero}`}
                  onClick={() => setSelectedId(property.id)}
                  style={{
                    left: `${property.pontoMapa.x}%`,
                    top: `${property.pontoMapa.y}%`,
                  }}
                  className={`absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-xs font-bold text-brand-primary-contrast shadow ${selectedId === property.id ? "bg-brand-primary ring-2 ring-brand-primary/50" : "bg-brand-primary"}`}
                >
                  {property.sequenciaPercurso}
                </button>
              ))}
          </MapViewport>
          {selected && (
            <p className="mt-3 text-sm text-slate-800">
              <strong>
                {selected.logradouro}, {selected.numero}
              </strong>{" "}
              · {selected.codigoLocal} · Quarteirão {selected.quarteirao}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
