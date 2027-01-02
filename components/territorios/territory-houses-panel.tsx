"use client";

import { useMemo, useState } from "react";

type TerritoryDto = { id: string; nome: string; distrito?: string };
type PropertyDto = {
  id: string;
  codigoLocal?: string;
  logradouro?: string;
  numero?: string;
  quarteirao?: string;
  tipo?: string;
  territorioId?: string;
  ultimaVisita?: { acesso?: string; dataAtividade?: string } | null;
};
const emptyProperties: PropertyDto[] = [];

export function TerritoryHousesPanel({ apiData }: { apiData?: unknown }) {
  const payload = apiData as
    | { territories?: TerritoryDto[]; properties?: PropertyDto[] }
    | undefined;
  const territories = Array.isArray(payload?.territories)
    ? payload.territories
    : [];
  const properties = Array.isArray(payload?.properties)
    ? payload.properties
    : emptyProperties;
  const [territoryId, setTerritoryId] = useState(territories[0]?.id ?? "");
  const territory =
    territories.find((item) => item.id === territoryId) ?? territories[0];
  const houses = useMemo(() => {
    if (!territory) return [];
    return properties.filter(
      (property) => property.territorioId === territory.nome,
    );
  }, [properties, territory]);
  const visitedCount = houses.filter(
    (property) => property.ultimaVisita,
  ).length;

  return (
    <section
      aria-labelledby="casas-territoriais-heading"
      className="border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-brand-primary">
            Cadastro territorial · API
          </p>
          <h2
            id="casas-territoriais-heading"
            className="mt-1 text-lg font-bold text-slate-950"
          >
            Imóveis por território
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
            Endereços retornados pelo cadastro de imóveis da prefeitura.
          </p>
        </div>
        <label className="text-sm font-semibold text-slate-700">
          Território
          <select
            value={territory?.id ?? ""}
            onChange={(event) => setTerritoryId(event.target.value)}
            className="ml-2 border border-slate-300 bg-white px-3 py-2 font-normal"
          >
            {territories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nome} · {item.distrito}
              </option>
            ))}
          </select>
        </label>
      </div>
      {territory ? (
        <>
          <p className="mt-4 text-sm text-slate-700">
            <strong>{territory.nome}</strong> ·{" "}
            {territory.distrito ?? "Zona não informada"} · {houses.length}{" "}
            imóveis · {visitedCount} com visita registrada
          </p>
          {houses.length ? (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {houses.map((property) => (
                <article
                  key={property.id}
                  className="border border-slate-200 p-3"
                >
                  <p className="font-mono text-xs font-semibold text-slate-900">
                    {property.codigoLocal ?? property.id}
                  </p>
                  <p className="mt-2 text-xs text-slate-600">
                    {property.logradouro ?? "Logradouro não informado"},{" "}
                    {property.numero ?? "s/n"}
                  </p>
                  <p className="mt-2 text-xs text-slate-600">
                    Quarteirão {property.quarteirao ?? "não informado"} ·{" "}
                    {property.tipo ?? "Tipo não informado"}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-slate-700">
                    {property.ultimaVisita
                      ? `Visita registrada${property.ultimaVisita.dataAtividade ? ` em ${property.ultimaVisita.dataAtividade}` : ""}`
                      : "Sem visita registrada"}
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-600">
              A API não retornou imóveis para este território.
            </p>
          )}
        </>
      ) : (
        <p className="mt-4 text-sm text-slate-600">
          A API não retornou territórios.
        </p>
      )}
    </section>
  );
}
