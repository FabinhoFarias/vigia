/** Projeção do vínculo municipal usada em listagens e autorizações. */
export interface MunicipalUserRecord extends Record<string, unknown> {
  id: string;
  municipalityId: string;
  nome: string;
  funcao: string;
  role: string;
  secretariaId?: string;
  unidadeIds?: string[];
}
