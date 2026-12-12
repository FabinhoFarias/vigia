import type {
  MunicipalAccessPort,
  MunicipalAccessPrincipal,
  MunicipalResourceScope,
  MunicipalUserScope,
} from "../ports/inbound/municipal-access";

/** Regras de autorização por prefeitura, secretaria e unidade organizacional. */
export class MunicipalAccessPolicy implements MunicipalAccessPort {
  constructor(
    private readonly secretaryForUnit: (unitId: string) => string | undefined,
  ) {}

  allowsResource(
    principal: MunicipalAccessPrincipal,
    resource: MunicipalResourceScope,
  ) {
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
    record: Record<string, unknown> | null,
  ) {
    if (!record || record.municipalityId !== principal.municipalityId)
      return false;
    if (principal.role === "AGENTE_CAMPO" && record.userId !== principal.id)
      return false;

    const secretaryIds = Array.isArray(record.secretariaIds)
      ? (record.secretariaIds as string[])
      : [];
    const unitIds = Array.isArray(record.unidadeIds)
      ? (record.unidadeIds as string[])
      : [];

    return (
      secretaryIds.length > 0 &&
      unitIds.length > 0 &&
      secretaryIds.every((id) => principal.secretariaIds.includes(id)) &&
      unitIds.every((id) => principal.unidadeIds.includes(id))
    );
  }
}
