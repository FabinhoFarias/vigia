export type LocationEventKind = "posicao" | "foco";

export interface AgentLocationEvent {
  agentId: string;
  latitude: number;
  longitude: number;
  timestamp: string;
  kind: LocationEventKind;
}

export interface MunicipalAgentLocationEvent extends AgentLocationEvent {
  municipalityId: string;
  cycleId?: string;
}
