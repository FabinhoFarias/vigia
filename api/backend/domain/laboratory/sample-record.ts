/** Projeção temporária para integrar os mocks existentes do laboratório.
 * Regras de análise permanecem em espera até validação do fluxo laboratorial.
 */
export interface SampleRecord extends Record<string, unknown> {
  id: string;
  municipalityId: string;
  imovelId: string;
  status: string;
  resultado: unknown;
  codigo?: string;
  observacaoResultado?: string;
  analistaId?: string;
  analisadaEm?: string;
  recebidaEm?: string | null;
  recebidaPor?: string | null;
  analiseIniciadaEm?: string | null;
}
