import type {
  MunicipalAccessPort,
  MunicipalAccessPrincipal,
  MunicipalResourceScope,
  MunicipalUserScope,
  MunicipalSynchronizationScope,
} from "../ports/municipal-access";

/** Regras de autorização por prefeitura, secretaria e unidade organizacional. */
export class MunicipalAccessPolicy implements MunicipalAccessPort {
  constructor(
    private readonly secretaryForUnit: (unitId: string) => string | undefined,
  ) {}

  allowsResource(
    principal: MunicipalAccessPrincipal,
    resource: MunicipalResourceScope,
  ) {
    if (
      principal.isPlatformAdmin &&
      principal.role === "ADMIN" &&
      (!resource.municipalityId ||
        resource.municipalityId === principal.municipalityId)
    )
      return true;
    return Boolean(
      (!resource.municipalityId ||
        resource.municipalityId === principal.municipalityId) &&
        resource.secretariaId &&
        resource.unidadeId &&
        principal.secretariaIds.includes(resource.secretariaId) &&
        principal.unidadeIds.includes(resource.unidadeId) &&
        this.secretaryForUnit(resource.unidadeId) === resource.secretariaId,
    );
  }

  allowsUser(principal: MunicipalAccessPrincipal, target: MunicipalUserScope) {
    if (principal.isPlatformAdmin && principal.role === "ADMIN")
      return target.municipalityId === principal.municipalityId;
    return (
      target.municipalityId === principal.municipalityId &&
      (principal.role !== "AGENTE_CAMPO" || target.id === principal.id) &&
      Boolean(
        target.secretariaId &&
          principal.secretariaIds.includes(target.secretariaId) &&
          target.unidadeIds?.some(
            (unitId) =>
              principal.unidadeIds.includes(unitId) &&
              this.secretaryForUnit(unitId) === target.secretariaId,
          ),
      )
    );
  }

  allowsSynchronization(
    principal: MunicipalAccessPrincipal,
    record: MunicipalSynchronizationScope | null,
  ) {
    if (!record || record.municipalityId !== principal.municipalityId)
      return false;
    if (principal.isPlatformAdmin && principal.role === "ADMIN") return true;
    if (principal.role === "AGENTE_CAMPO" && record.userId !== principal.id)
      return false;

    const secretaryIds = record.secretariaIds ?? [];
    const unitIds = record.unidadeIds ?? [];

    return (
      secretaryIds.length > 0 &&
      unitIds.length > 0 &&
      secretaryIds.every((id) => principal.secretariaIds.includes(id)) &&
      unitIds.every((id) => principal.unidadeIds.includes(id))
    );
  }
}
