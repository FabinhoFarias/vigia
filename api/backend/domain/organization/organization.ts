/** Recorte institucional municipal para autorização por secretaria e unidade. */
export interface MunicipalityOrganizationRecord {
  municipalityId: string;
  secretarias: readonly { id: string; nome: string }[];
  unidades: readonly { id: string; secretariaId: string }[];
}
