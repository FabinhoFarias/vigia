/** Contratos compartilhados das respostas da API consumidas pelo frontend. */

export const DEFAULT_BRAND_PRIMARY_COLOR = "#1d4ed8";
const BRAND_PRIMARY_HEX = /^#[0-9a-f]{6}$/i;

/** Retorna somente cores CSS hexadecimais completas, com fallback fixo seguro. */
export function sanitizeBrandPrimaryColor(value: unknown): string {
  return typeof value === "string" && BRAND_PRIMARY_HEX.test(value)
    ? value
    : DEFAULT_BRAND_PRIMARY_COLOR;
}

/** Escolhe texto preto ou branco para manter contraste WCAG AA no destaque. */
export function brandPrimaryContrastMode(value: unknown): "dark" | "light" {
  const color = sanitizeBrandPrimaryColor(value);
  const channels = [1, 3, 5].map(
    (index) => Number.parseInt(color.slice(index, index + 2), 16) / 255,
  );
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  const luminance =
    0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
  return luminance > 0.179128 ? "dark" : "light";
}

export interface MunicipalBrandingDTO {
  primaryColor: string | null;
}

export type SyncStatus = "RECEBIDA" | "PENDENTE";
export type LocationEventKind = "posicao" | "foco";
export interface AgentLocationEventDTO {
  agentId: string;
  latitude: number;
  longitude: number;
  timestamp: string;
  kind: LocationEventKind;
  cycleId?: string;
}
export interface MapBoundsDTO {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

export type SanitationStatus = "ABERTO" | "EM_TRATATIVA" | "RESOLVIDO";
export interface SanitationPointDTO {
  id: string;
  municipalityId: string;
  tipo: string;
  endereco: string;
  bairro: string;
  responsavel: string;
  prazo: string;
  status: SanitationStatus;
  observacoes?: string;
  agravos?: string[];
  historico?: Array<{
    status?: SanitationStatus;
    em?: string;
    por?: string;
    observacao?: string;
  }>;
}
export interface HotspotSnapshotDTO {
  municipalityId: string;
  events: AgentLocationEventDTO[];
  mapBounds: MapBoundsDTO;
  origem: string;
}

export type TaskStatus =
  | "OPEN"
  | "IN_PROGRESS"
  | "AWAITING_APPROVAL"
  | "APPROVED";
export type TaskPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type TaskOriginType =
  | "CYCLE_ACTION"
  | "VISIT_RETURN"
  | "REPORT_REVIEW"
  | "TERRITORY_DIVERGENCE";
export interface TaskDTO {
  id: string;
  municipalityId: string;
  cycleId: string;
  title: string;
  description: string;
  assigneeId: string;
  createdById: string;
  dueDate: string;
  priority: TaskPriority;
  originType?: TaskOriginType;
  originId?: string;
  status: TaskStatus;
  completedAt?: string;
  approvedAt?: string;
  approvedById?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}
export interface CreateTaskDTO {
  cycleId: string;
  title: string;
  description: string;
  assigneeId: string;
  dueDate: string;
  priority: TaskPriority;
  originType?: TaskOriginType;
  originId?: string;
}
export const userRoles = [
  "ADMIN",
  "GESTOR",
  "EPIDEMIOLOGISTA",
  "AGENTE_CAMPO",
  "LABORATORISTA",
  "DIGITADOR",
  "PROFISSIONAL_APS",
] as const;
export type Role = (typeof userRoles)[number];
export type AccountStatus = "Ativo" | "Inativo";
export interface MunicipalContextDTO {
  municipalityId: string;
  municipio: string;
  state: string | null;
}
export const operationalFunctions = [
  "CAMPO",
  "DIGITACAO",
  "LABORATORIO",
  "LARVICIDA",
  "PONTO_ESTRATEGICO",
] as const;
export type OperationalFunction = (typeof operationalFunctions)[number];

export interface TerritorialAssignmentDTO {
  sectorCode?: string;
  sectorName?: string;
  microareaCode?: string;
  microareaName?: string;
  localityCode?: string;
  localityName?: string;
  blockCodes: string[];
  source: "sispncd" | "sisloc" | "municipal" | "manual";
  sourceFile?: string;
  validFrom?: string;
  validUntil?: string;
}

export interface UserAccountDTO {
  id: string;
  name: string;
  email: string;
  cpf: string;
  role: Role;
  territory: string;
  municipality: string;
  mfa: boolean;
  status: AccountStatus;
  lastAccess: string;
  lastSync?: string;
  avatarUrl?: string;
  operationalFunctions?: OperationalFunction[];
  territorialAssignments?: TerritorialAssignmentDTO[];
}

export type UserFormDTO = Pick<
  UserAccountDTO,
  "name" | "email" | "cpf" | "role" | "territory" | "mfa"
> & { operationalFunctions: OperationalFunction[] };

export interface MunicipalityConfigurationDTO {
  name: string;
  state: string;
  prefeitura: string;
  district: string;
}

export interface MunicipalAdminConfigurationInputDTO {
  municipio: string;
  secretariats: Array<{ id?: string; name: string; active: boolean }>;
  units: Array<{
    id?: string;
    name: string;
    type: string | null;
    active: boolean;
    secretariaId: string;
  }>;
  modules: Array<{ id: string; enabled: boolean }>;
  branding: { shortName: string; primaryColor: string } | null;
  parameters: {
    cycleDays: number;
    strategicInspectionDays: number;
    defaultZone: string;
    epidemiologicalWeekStart: string;
  } | null;
  residentPrivacy?: {
    exibirDadosMoradorParaAce: boolean;
    mascararCpfParaAce: boolean;
    horarioInicio: string;
    horarioFim: string;
    diasPermitidos: string[];
    fusoHorario: string;
    vigenciaAtiva: boolean;
    excecoesAceIds: string[];
  };
}

export type RiskLevel = "Baixo" | "Médio" | "Alto" | "Crítico";
export interface NeighborhoodDTO {
  id: string;
  name: string;
  city: string;
  district: string;
  population: number;
  suspectedCases: number;
  forecastCases: number;
  ratePer100k: number;
  incidenceProbability: number;
  risk: RiskLevel;
  density: number;
  vectorFoci: number;
  apsVisits: number;
  apsCases: number;
  apsStatus: string;
  trigger: boolean;
}

// Aliases de compatibilidade entre DTOs consumidos pelo front e os nomes
// históricos usados pelos formulários da aplicação.
export type MunicipalityConfiguration = MunicipalityConfigurationDTO;
export type Neighborhood = NeighborhoodDTO;
export type UserAccount = UserAccountDTO;
export type UserForm = UserFormDTO;
export type TerritorialAssignment = TerritorialAssignmentDTO;

export type PropertyType =
  | "RESIDENCIAL"
  | "PREDIO"
  | "COMERCIAL"
  | "TERRENO"
  | "ESCOLA"
  | "UBS"
  | "IGREJA"
  | "INDUSTRIAL"
  | "PONTO_ESTRATEGICO"
  | "OUTRO";

export interface FieldVisitFormDTO {
  atividade: "LI" | "LI_T" | "PE" | "T" | "DF" | "PVE";
  horaEntrada: string;
  tipoVisita: "N" | "R";
  supervisor: string;
  sequenciaNumero: number;
  depositos: Record<"A1" | "A2" | "B" | "C" | "D1" | "D2" | "E", number>;
  imovelInspecionado: boolean;
  imovelDesocupado?: boolean | "S" | "N";
  amostraInicial: number;
  amostraFinal: number;
  quantidadeTubitos: number;
  depositosEliminados: number;
  imovelTratado: boolean;
  larvicida1Tipo: string;
  larvicida1Quantidade: number;
  larvicida1Depositos: number;
  larvicida2Tipo: string;
  larvicida2Quantidade: number;
  larvicida2Depositos: number;
  perifocalTipo: string;
  perifocalCargas: number;
  observacoes: string;
}

export interface FieldVisitDTO {
  id: string;
  revisaoId: string;
  jornadaId: string;
  itemPlanejamentoId: string;
  modalidadeVersaoId: string;
  autorId: string;
  dataAtividade: string;
  visitadoEm?: string;
  situacao?: "TRABALHADO" | "FECHADA" | "RECUSADA" | "DESOCUPADO";
  lancadaEm: string;
  acesso: "REALIZADO" | "FECHADO" | "RECUSA";
  statusConteudo: "CONCLUIDO";
  formulario: FieldVisitFormDTO;
  posicao: {
    latitude: number;
    longitude: number;
    origem: "GPS" | "CADASTRO_DEMO";
    precisaoMetros: number;
  };
  operacaoSync: {
    id: string;
    operationUuid: string;
    deviceId: string;
    baseVersion: number;
    status: SyncStatus;
    recebidaEm: string | null;
  };
}

export type VisitOccurrenceRiskDTO = "BAIXO" | "MEDIO" | "ALTO";

export interface CreateVisitOccurrenceDTO {
  tipo: string;
  municipalityId?: string;
  visitId?: string;
  descricao?: string;
  categoria?: string;
  local?: string;
  risco?: VisitOccurrenceRiskDTO;
}

export interface VisitOccurrenceDTO {
  id: string;
  visitId?: string;
  municipalityId?: string;
  tipo?: string;
  descricao?: string;
  categoria?: string;
  local?: string;
  risco?: VisitOccurrenceRiskDTO;
  createdAt?: string;
}

export interface SectorPropertyDTO {
  id: string;
  imovelVersaoId: string;
  codigoLocal: string;
  logradouro: string;
  numero: string;
  complemento?: string;
  tipo: PropertyType;
  situacaoCadastral: "ATIVO" | "EM_CONFERENCIA";
  zona: "URBANA" | "RURAL";
  territorioId: string;
  territorioVersaoId: string;
  setor: string;
  quarteirao: string;
  bairro?: string;
  alertaBairro?: boolean;
  lado: "NORTE" | "SUL";
  sequenciaPercurso: number;
  coordenadas: {
    latitude: number;
    longitude: number;
    origem: "CADASTRO_DEMO";
  };
  pontoMapa: { x: number; y: number };
  ultimaVisita: FieldVisitDTO | null;
  /** Última visita do imóvel em cada ciclo disponível no mock da API. */
  visitasPorCiclo?: Record<
    string,
    | (Pick<FieldVisitDTO, "id" | "acesso" | "dataAtividade"> & {
        situacao?: FieldVisitDTO["situacao"];
        visitadoEm?: string;
        formulario: Pick<FieldVisitFormDTO, "depositos" | "imovelDesocupado">;
      })
    | null
  >;
  semVisita?: boolean;
  exibirDadosMoradorParaAce?: boolean;
  mascararCpfParaAce?: boolean;
  moradoresResponsaveis?: Array<{
    statusVinculoAps: "CONFIRMADO" | "AMBIGUO" | "INDISPONIVEL";
    visivel: boolean;
    motivoOcultacao?: "POLITICA_MUNICIPAL";
    nomeCompleto?: string;
    cpf?: string;
  }>;
  /** Campo singular mantido para compatibilidade com clientes legados. */
  moradorResponsavel?: {
    statusVinculoAps: "CONFIRMADO" | "AMBIGUO" | "INDISPONIVEL";
    visivel: boolean;
    motivoOcultacao?: "POLITICA_MUNICIPAL" | "FORA_DO_EXPEDIENTE";
    nomeCompleto?: string;
    cpf?: string;
  };
  fonteDadosMoradores?: string;
  fonteAtualizadaEm?: string | null;
  consultadoEm?: string;
  dadosDemonstrativos?: boolean;
  atualizacaoFonte?: "SIMULADA" | "NAO_INFORMADA";
  statusConsultaMoradores?:
    | "DISPONIVEL"
    | "SEM_REGISTRO_MOCK"
    | "ACESSO_NEGADO"
    | "FORA_DO_EXPEDIENTE";
  codigoBloqueio?: "ACCESS_OUTSIDE_WORK_HOURS";
  motivoBloqueio?: string;
}

export type LaboratorySampleStatus =
  | "COLETADA"
  | "RECEBIDA"
  | "EM_ANALISE"
  | "CONCLUIDA"
  | "INCONCLUSIVA";
export type LaboratorySpecies =
  | "AEDES_AEGYPTI"
  | "AEDES_ALBOPICTUS"
  | "OUTRA"
  | "NAO_IDENTIFICADA";
export type LaboratoryPhase = "LARVA" | "PUPA" | "ADULTO" | "EXUVIA";

export interface LaboratoryResultDTO {
  species: LaboratorySpecies;
  phase: LaboratoryPhase;
  specimenCount: number;
  method: string;
  conclusion: "POSITIVO" | "NEGATIVO" | "INCONCLUSIVO";
  notes: string;
  analyzedBy: string;
  completedAt: string;
}

export interface LaboratorySampleDTO {
  id: string;
  code: string;
  status: LaboratorySampleStatus;
  property: {
    id: string;
    localCode: string;
    street: string;
    number: string;
    block: string;
    sector: string;
  };
  visitId: string;
  collectedBy: string;
  collectedAt: string;
  tubeCount: number;
  sourceDeposit: string;
  receivedAt: string | null;
  receivedBy: string | null;
  analysisStartedAt: string | null;
  result: LaboratoryResultDTO | null;
}

export type TerritoryReviewStatus = "VALIDADO" | "DIVERGENCIA" | "CONFERIR";
export interface TerritoryReviewItemDTO {
  id: string;
  street: string;
  number: string;
  neighborhood: string;
  sector: string;
  block: number;
  status: TerritoryReviewStatus;
  issue: string;
}
