import type { MunicipalAgentLocationEvent } from "../../../modules/territorios/domain/location-event";

export type MockLocationEvent = MunicipalAgentLocationEvent;

export const mockMapBounds = {
  "lagoa-de-itaenga": {
    minLat: -7.97,
    maxLat: -7.93,
    minLon: -35.32,
    maxLon: -35.25,
  },
  recife: {
    minLat: -8.14,
    maxLat: -8.09,
    minLon: -34.98,
    maxLon: -34.92,
  },
} as const;

const lagoaEvents: MockLocationEvent[] = [
  ["u-4", -7.94, -35.29, "08:30", "posicao"],
  ["u-4", -7.945, -35.285, "09:15", "posicao"],
  ["u-5", -7.95, -35.28, "08:40", "posicao"],
  ["u-5", -7.948, -35.275, "10:05", "posicao"],
  ["u-8", -7.96, -35.3, "08:50", "posicao"],
  ["u-8", -7.955, -35.292, "10:15", "posicao"],
  ["u-10", -7.935, -35.27, "09:05", "posicao"],
  ["u-10", -7.938, -35.278, "10:20", "posicao"],
  ["u-4", -7.944, -35.284, "10:12", "foco"],
  ["u-5", -7.949, -35.277, "10:28", "foco"],
  ["u-8", -7.957, -35.294, "10:48", "foco"],
  ["u-10", -7.937, -35.276, "11:02", "foco"],
].map(([agentId, latitude, longitude, time, kind]) => ({
  municipalityId: "lagoa-de-itaenga",
  agentId: String(agentId),
  latitude: Number(latitude),
  longitude: Number(longitude),
  timestamp: `2026-11-22T${time}:00-03:00`,
  kind: kind as MockLocationEvent["kind"],
}));

const recifeEvents = lagoaEvents.map((event) => ({
  ...event,
  municipalityId: "recife",
  agentId: event.agentId.replace("u-", "recife-u-"),
  latitude: event.latitude - 0.16,
  longitude: event.longitude + 0.34,
}));

export const mockLocationEvents = [...lagoaEvents, ...recifeEvents];
