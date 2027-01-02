"use client";

import { useEffect, useRef } from "react";
import { sanitizeBrandPrimaryColor } from "@/app/api/contracts";
import type { AgentLocationEvent } from "@/app/shared/operacao/hotspots";
import { loadGoogleMaps } from "./google-map-viewport";

type Props = { events: AgentLocationEvent[]; showAgents: boolean };

export function GoogleHotspotMap({ events, showAgents }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let disposed = false;
    void loadGoogleMaps().then(() => {
      if (disposed || !ref.current || !window.google?.maps) return;
      const maps = window.google.maps;
      const brandPrimary = sanitizeBrandPrimaryColor(
        getComputedStyle(ref.current).getPropertyValue("--brand-primary"),
      );
      const map = new maps.Map(ref.current, {
        center: { lat: -7.936, lng: -35.293 },
        zoom: 14,
        mapId: "VIGIA_DEMO_MAP",
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
      });
      map.data.loadGeoJson("/geo/ibge-lagoa-itaenga-setores.geojson");
      map.data.setStyle({
        strokeColor: brandPrimary,
        strokeWeight: 1.5,
        fillColor: brandPrimary,
        fillOpacity: 0.18,
      });
      events
        .filter((event) => showAgents || event.kind === "foco")
        .forEach((event) => {
          const marker = new maps.marker.AdvancedMarkerElement({
            map,
            position: { lat: event.latitude, lng: event.longitude },
            title: `${event.agentId} · ${event.kind}`,
          });
          marker.addListener("click", () => undefined);
        });
    });
    return () => {
      disposed = true;
    };
  }, [events, showAgents]);
  return (
    <div
      ref={ref}
      className="h-full min-h-[360px] w-full"
      aria-label="Google Maps com hotspots e posições dos agentes"
    />
  );
}
