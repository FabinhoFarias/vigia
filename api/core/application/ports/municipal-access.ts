export interface MunicipalAccessPrincipal {
  id: string;
  role: string;
  municipalityId: string;
  secretariaIds: readonly string[];
  unidadeIds: readonly string[];
  isPlatformAdmin?: boolean;
}

export interface MunicipalResourceScope {
  municipalityId?: string | null;
  secretariaId?: string | null;
  unidadeId?: string | null;
}

export interface MunicipalUserScope extends MunicipalResourceScope {
  id: string;
  unidadeIds?: readonly string[];
}

export interface MunicipalSynchronizationScope {
  municipalityId: string;
  userId?: string;
  secretariaIds?: readonly string[];
  unidadeIds?: readonly string[];
}

/** Porta para as regras de escopo da aplicação, independente do Express. */
export interface MunicipalAccessPort {
  allowsResource(
    principal: MunicipalAccessPrincipal,
    resource: MunicipalResourceScope,
  ): boolean;
  allowsUser(
    principal: MunicipalAccessPrincipal,
    target: MunicipalUserScope,
  ): boolean;
  allowsSynchronization(
    principal: MunicipalAccessPrincipal,
    record: MunicipalSynchronizationScope | null,
  ): boolean;
}
