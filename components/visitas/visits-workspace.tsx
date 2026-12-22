"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Church,
  Factory,
  House,
  Hospital,
  MapPinHouse,
  Search,
  School,
  Store,
  TreePine,
  Warehouse,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PageHeading } from "@/components/plataforma/dashboard-ui";
import type { SectorPropertyDTO } from "@/app/api/contracts";
import { formatMunicipalMonth, municipalDateIso } from "@/app/shared/date-time";
import {
  countUnvisitedProperties,
  filterProperties,
  groupProperties,
  outcomeForProperty,
  propertyNeedsAlert,
  visitInCycle,
  type PropertyGrouping,
  type VisitFilter,
  type VisitOutcome,
} from "@/app/shared/visitas/visit-presentation";

function cycleOptions(requiredCycle?: string) {
  const [year, month] = municipalDateIso().split("-").map(Number);
  const options = Array.from({ length: 6 }, (_, offset) => {
    const firstMonth = Math.floor((month - 1) / 2) * 2 + 1 - offset * 2;
    const firstDate = new Date(Date.UTC(year, firstMonth - 1, 15));
    const firstYear = firstDate.getUTCFullYear();
    const firstMonthNumber = firstDate.getUTCMonth() + 1;
    const secondMonthNumber = firstMonthNumber + 1;
    const secondYear = secondMonthNumber > 12 ? firstYear + 1 : firstYear;
    const normalizedSecondMonth = ((secondMonthNumber - 1) % 12) + 1;
    return {
      key: `${firstYear}-${Math.floor((firstMonthNumber - 1) / 2) + 1}`,
      label: `${formatMunicipalMonth(`${firstYear}-${String(firstMonthNumber).padStart(2, "0")}-15`)}–${formatMunicipalMonth(`${secondYear}-${String(normalizedSecondMonth).padStart(2, "0")}-15`)} / ${firstYear}`,
    };
  });
  if (
    requiredCycle &&
    !options.some((option) => option.key === requiredCycle)
  ) {
    const [year, period] = requiredCycle.split("-").map(Number);
    if (Number.isInteger(year) && period >= 1 && period <= 6) {
      const firstMonth = (period - 1) * 2 + 1;
      const secondMonth = firstMonth + 1;
      options.unshift({
        key: requiredCycle,
        label: `${formatMunicipalMonth(`${year}-${String(firstMonth).padStart(2, "0")}-15`)}–${formatMunicipalMonth(`${year}-${String(secondMonth).padStart(2, "0")}-15`)} / ${year}`,
      });
    }
  }
  return options;
}

const outcomeLabels: Record<VisitOutcome, string> = {
  VISITADO: "Concluída / Trabalhada",
  RECUSA: "Recusada",
  FECHADO: "Fechada",
  DESOCUPADO: "Desocupado",
  NAO_VISITADO: "Não visitado no ciclo",
};

const outcomeStyles: Record<VisitOutcome, string> = {
  VISITADO:
    "border-emerald-600 bg-emerald-100 text-emerald-950 hover:bg-emerald-200",
  RECUSA: "border-orange-500 bg-orange-100 text-orange-950 hover:bg-orange-200",
  FECHADO: "border-amber-500 bg-amber-100 text-amber-950 hover:bg-amber-200",
  DESOCUPADO: "border-slate-400 bg-slate-100 text-slate-900 hover:bg-slate-200",
  NAO_VISITADO:
    "border-color-border bg-white text-slate-900 hover:border-red-300 hover:bg-slate-50",
};

function propertyType(type: SectorPropertyDTO["tipo"]) {
  const labels: Record<SectorPropertyDTO["tipo"], string> = {
    RESIDENCIAL: "Residência",
    PREDIO: "Prédio",
    COMERCIAL: "Comércio",
    TERRENO: "Terreno baldio",
    ESCOLA: "Escola",
    UBS: "Unidade de saúde",
    IGREJA: "Igreja",
    INDUSTRIAL: "Indústria",
    PONTO_ESTRATEGICO: "Ponto estratégico",
    OUTRO: "Outro",
  };
  return labels[type];
}

function propertyTypeIcon(type: SectorPropertyDTO["tipo"]): LucideIcon {
  const icons: Record<SectorPropertyDTO["tipo"], LucideIcon> = {
    RESIDENCIAL: House,
    PREDIO: Building2,
    COMERCIAL: Store,
    TERRENO: TreePine,
    ESCOLA: School,
    UBS: Hospital,
    IGREJA: Church,
    INDUSTRIAL: Factory,
    PONTO_ESTRATEGICO: MapPinHouse,
    OUTRO: Warehouse,
  };
  return icons[type];
}

export function VisitsWorkspace({
  title = "Imóveis do meu setor",
  description = "Organize por quarteirão ou rua e acompanhe a situação de cada imóvel no ciclo de dois meses.",
  eyebrow = "Operação de campo · ACE",
  properties: initialProperties = [],
  initialCycle,
}: {
  title?: string;
  description?: string;
  eyebrow?: string;
  properties?: SectorPropertyDTO[];
  initialCycle?: string;
} = {}) {
  const cycles = useMemo(() => cycleOptions(initialCycle), [initialCycle]);
  const properties = initialProperties;
  const [cycle, setCycle] = useState(() =>
    cycles.some((item) => item.key === initialCycle)
      ? initialCycle!
      : cycles[0].key,
  );
  const [grouping, setGrouping] = useState<PropertyGrouping>("quarteirao");
  const [search, setSearch] = useState("");
  const [visitFilter, setVisitFilter] = useState<VisitFilter>("TODOS");

  const filtered = useMemo(() => {
    return filterProperties(properties, cycle, visitFilter, search);
  }, [cycle, properties, search, visitFilter]);

  const unvisitedCount = useMemo(
    () => countUnvisitedProperties(properties, cycle),
    [cycle, properties],
  );

  const groups = useMemo(() => {
    return groupProperties(filtered, grouping, cycle);
  }, [cycle, filtered, grouping]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeading
          eyebrow={eyebrow}
          title={title}
          description={description}
        />
        <Link
          href="/visitas/historico"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
        >
          Meu histórico
        </Link>
      </div>
      <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
        <label className="w-full text-sm font-semibold text-slate-800">
          <span className="mb-1 block">Buscar imóvel</span>
          <span className="relative block">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar rua, número ou quarteirão"
              style={{ borderRadius: "var(--radius-default)" }}
              className="h-11 w-full rounded-[var(--radius-default)] border border-slate-300 bg-white pl-10 pr-3 text-sm font-normal"
            />
          </span>
        </label>
        <div className="mt-3 grid w-full grid-cols-1 items-end gap-3 sm:grid-cols-3">
          <label className="w-full min-w-0 text-left text-xs font-semibold text-slate-700">
            Ciclo bimestral
            <select
              value={cycle}
              onChange={(event) => {
                const nextCycle = event.target.value;
                setCycle(nextCycle);
              }}
              className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal"
            >
              {cycles.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="w-full min-w-0 text-left text-xs font-semibold text-slate-700">
            <legend className="mb-1">Organizar por</legend>
            <div className="flex w-full rounded-lg border border-slate-300 p-1">
              <button
                type="button"
                aria-pressed={grouping === "quarteirao"}
                onClick={() => setGrouping("quarteirao")}
                style={{ borderRadius: "var(--radius-default)" }}
                className={`min-h-9 flex-1 rounded-[var(--radius-default)] px-3 text-sm ${grouping === "quarteirao" ? "bg-emerald-800 text-white" : "text-slate-700"}`}
              >
                Quarteirão
              </button>
              <button
                type="button"
                aria-pressed={grouping === "rua"}
                onClick={() => setGrouping("rua")}
                style={{ borderRadius: "var(--radius-default)" }}
                className={`min-h-9 flex-1 rounded-[var(--radius-default)] px-3 text-sm ${grouping === "rua" ? "bg-emerald-800 text-white" : "text-slate-700"}`}
              >
                Rua
              </button>
            </div>
          </fieldset>
          <fieldset className="w-full min-w-0 text-xs font-semibold text-slate-700">
            <legend className="mb-1 text-left">Filtros</legend>
            <div className="flex w-full flex-col rounded-lg border border-slate-300 p-1 sm:flex-row">
              {(["TODOS", "NAO_VISITADOS", "PENDENCIAS"] as VisitFilter[]).map(
                (filter) => (
                  <button
                    key={filter}
                    type="button"
                    aria-pressed={visitFilter === filter}
                    onClick={() => setVisitFilter(filter)}
                    style={{ borderRadius: "var(--radius-default)" }}
                    className={`min-h-9 min-w-32 flex-1 rounded-[var(--radius-default)] px-4 text-sm font-semibold ${visitFilter === filter ? "bg-emerald-800 text-white" : "bg-white text-slate-700"}`}
                  >
                    {filter === "TODOS"
                      ? "Todos"
                      : filter === "NAO_VISITADOS"
                        ? "Não visitados"
                        : "Pendências"}
                  </button>
                ),
              )}
            </div>
          </fieldset>
        </div>
      </section>
      <p className="mt-3 text-sm text-slate-600" aria-live="polite">
        {properties.length} imóveis atribuídos · {unvisitedCount} sem visita
        neste ciclo.
      </p>
      <div className="mt-4 space-y-4">
        {groups.map(([key, items]) => (
          <section
            key={key}
            className="rounded-lg border border-slate-200 bg-white p-3 sm:p-5"
          >
            <h2 className="text-base font-bold text-slate-950">
              {grouping === "quarteirao" ? `Quarteirão ${key}` : key}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {items.length} imóveis ·{" "}
              {grouping === "quarteirao"
                ? [
                    ...new Set(items.map((property) => property.logradouro)),
                  ].join(" · ")
                : [
                    ...new Set(items.map((property) => property.quarteirao)),
                  ].join(" · ")}
            </p>
            <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-10">
              {items.map((property) => {
                const state = outcomeForProperty(property, cycle);
                const visit = visitInCycle(property, cycle);
                const showAlert = propertyNeedsAlert(property, cycle);
                const deposits = visit?.formulario?.depositos
                  ? Object.values(visit.formulario.depositos).reduce(
                      (total, value) => total + Number(value ?? 0),
                      0,
                    )
                  : 0;
                const PropertyIcon = propertyTypeIcon(property.tipo);
                return (
                  <Link
                    key={property.id}
                    href={`/visitas/${property.id}?ciclo=${cycle}`}
                    aria-label={`${propertyType(property.tipo)}, número ${property.numero}, ${outcomeLabels[state]}`}
                    className={`relative flex aspect-square min-w-0 flex-col rounded-lg border-2 p-1.5 text-left shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 md:p-2 ${outcomeStyles[state]}`}
                  >
                    <span className="flex min-w-0 items-start justify-between gap-1">
                      <span className="flex min-w-0 items-center gap-1 truncate text-[clamp(0.55rem,2.6vw,0.75rem)] font-medium leading-tight md:text-xs">
                        <PropertyIcon
                          className="h-3.5 w-3.5 shrink-0 md:h-4 md:w-4"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {propertyType(property.tipo)}
                        </span>
                      </span>
                      {showAlert ? (
                        <span
                          className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 shadow-sm ring-1 ring-white md:ring-2"
                          aria-hidden="true"
                        />
                      ) : visit ? (
                        <span className="shrink-0 whitespace-nowrap text-[8px] font-bold md:text-[9px]">
                          {deposits} dep.
                        </span>
                      ) : (
                        <span className="shrink-0 whitespace-nowrap text-[7px] font-semibold md:text-[9px]">
                          Sem visita
                        </span>
                      )}
                    </span>
                    <strong className="absolute left-1/2 top-1/2 block -translate-x-1/2 -translate-y-1/2 text-xl leading-none md:text-2xl">
                      {property.numero}
                    </strong>
                    <span className="mt-auto block w-full truncate text-[8px] leading-tight sm:text-[9px] md:text-[10px]">
                      {grouping === "quarteirao"
                        ? property.logradouro
                        : property.quarteirao}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
        {groups.length === 0 && (
          <p className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            Nenhum imóvel encontrado.
          </p>
        )}
      </div>
      <p className="mt-4 text-xs text-slate-600">
        Dados fictícios fornecidos pela API. O histórico disponível contém a
        última visita de cada imóvel.
      </p>
    </div>
  );
}
