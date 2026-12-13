/** Escopo hierárquico confiável derivado da identidade autenticada. */
export interface TenantContext {
  plataformaId: string;
  prefeituraId: string;
  secretariaIds: readonly string[];
  unidadeIds: readonly string[];
}

export function createTenantContext(input: TenantContext): TenantContext {
  if (!input.plataformaId.trim() || !input.prefeituraId.trim()) {
    throw new Error("Contexto exige plataforma e prefeitura autenticadas.");
  }
  return {
    plataformaId: input.plataformaId,
    prefeituraId: input.prefeituraId,
    secretariaIds: [...input.secretariaIds],
    unidadeIds: [...input.unidadeIds],
  };
}
