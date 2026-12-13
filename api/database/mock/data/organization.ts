/** Estrutura organizacional usada para testar autorização em múltiplos escopos. */
export const mockOrganizations = [
  {
    municipalityId: "lagoa-de-itaenga",
    secretarias: [
      { id: "li-saude", nome: "Secretaria Municipal de Saúde" },
      { id: "li-obras", nome: "Secretaria Municipal de Obras" },
    ],
    unidades: [
      { id: "li-vigilancia-urbana", secretariaId: "li-saude" },
      { id: "li-vigilancia-rural", secretariaId: "li-saude" },
      { id: "li-cadastro-imobiliario", secretariaId: "li-obras" },
    ],
  },
  {
    municipalityId: "recife",
    secretarias: [
      { id: "recife-saude", nome: "Secretaria Municipal de Saúde" },
      { id: "recife-obras", nome: "Secretaria Municipal de Obras" },
    ],
    unidades: [
      { id: "recife-vigilancia-urbana", secretariaId: "recife-saude" },
      { id: "recife-vigilancia-rural", secretariaId: "recife-saude" },
      { id: "recife-cadastro-imobiliario", secretariaId: "recife-obras" },
    ],
  },
] as const;

export interface OrganizationScope {
  secretariaIds: string[];
  unidadeIds: string[];
}

const municipalityScope = (municipalityId: string): OrganizationScope => {
  const organization = mockOrganizations.find(
    (item) => item.municipalityId === municipalityId,
  );
  if (!organization) return { secretariaIds: [], unidadeIds: [] };
  return {
    secretariaIds: organization.secretarias.map((item) => item.id),
    unidadeIds: organization.unidades.map((item) => item.id),
  };
};

const scopedUsers: Record<string, Record<string, OrganizationScope>> = {
  "lagoa-de-itaenga": {
    "u-1": municipalityScope("lagoa-de-itaenga"),
    "u-2": {
      secretariaIds: ["li-saude"],
      unidadeIds: ["li-vigilancia-urbana", "li-vigilancia-rural"],
    },
    "u-3": {
      secretariaIds: ["li-saude"],
      unidadeIds: ["li-vigilancia-urbana", "li-vigilancia-rural"],
    },
    "u-4": {
      secretariaIds: ["li-saude"],
      unidadeIds: ["li-vigilancia-urbana"],
    },
    "u-5": {
      secretariaIds: ["li-saude"],
      unidadeIds: ["li-vigilancia-urbana"],
    },
    "u-6": {
      secretariaIds: ["li-saude"],
      unidadeIds: ["li-vigilancia-urbana"],
    },
    "u-7": {
      secretariaIds: ["li-saude"],
      unidadeIds: ["li-vigilancia-urbana", "li-vigilancia-rural"],
    },
    "u-8": { secretariaIds: ["li-saude"], unidadeIds: ["li-vigilancia-rural"] },
    "u-9": {
      secretariaIds: ["li-saude"],
      unidadeIds: ["li-vigilancia-urbana", "li-vigilancia-rural"],
    },
    "u-10": {
      secretariaIds: ["li-saude"],
      unidadeIds: ["li-vigilancia-rural"],
    },
  },
  recife: {
    "recife-admin": municipalityScope("recife"),
    "recife-gestor": {
      secretariaIds: ["recife-saude"],
      unidadeIds: ["recife-vigilancia-urbana", "recife-vigilancia-rural"],
    },
    "recife-epi": {
      secretariaIds: ["recife-saude"],
      unidadeIds: ["recife-vigilancia-urbana", "recife-vigilancia-rural"],
    },
    "recife-aps": {
      secretariaIds: ["recife-saude"],
      unidadeIds: ["recife-vigilancia-urbana", "recife-vigilancia-rural"],
    },
    "recife-u-4": {
      secretariaIds: ["recife-saude"],
      unidadeIds: ["recife-vigilancia-urbana"],
    },
    "recife-u-5": {
      secretariaIds: ["recife-saude"],
      unidadeIds: ["recife-vigilancia-rural"],
    },
    "recife-lab": {
      secretariaIds: ["recife-saude"],
      unidadeIds: ["recife-vigilancia-urbana"],
    },
    "recife-digitador": {
      secretariaIds: ["recife-saude"],
      unidadeIds: ["recife-vigilancia-urbana", "recife-vigilancia-rural"],
    },
  },
};

/** Escopos de usuários demonstrativos, injetados junto com o seed da API. */
export const mockOrganizationScopesByUser = scopedUsers;

export function organizationScopeForUser(
  municipalityId: string,
  userId: string,
): OrganizationScope {
  return (
    scopedUsers[municipalityId]?.[userId] ?? {
      secretariaIds: [],
      unidadeIds: [],
    }
  );
}

export function unitScopeForBlock(municipalityId: string, block: number) {
  if (municipalityId === "lagoa-de-itaenga")
    return block <= 30 ? "li-vigilancia-urbana" : "li-vigilancia-rural";
  if (municipalityId === "recife")
    return block <= 30 ? "recife-vigilancia-urbana" : "recife-vigilancia-rural";
  return null;
}

export function unitScopeForTerritory(
  municipalityId: string,
  zone: string | undefined,
) {
  const rural = zone?.toLocaleLowerCase("pt-BR") === "rural";
  if (municipalityId === "lagoa-de-itaenga")
    return rural ? "li-vigilancia-rural" : "li-vigilancia-urbana";
  if (municipalityId === "recife")
    return rural ? "recife-vigilancia-rural" : "recife-vigilancia-urbana";
  return null;
}

export function secretaryForUnit(unidadeId: string) {
  for (const organization of mockOrganizations) {
    const unit = (
      organization.unidades as readonly {
        id: string;
        secretariaId: string;
      }[]
    ).find((item) => item.id === unidadeId);
    if (unit) return unit.secretariaId;
  }
  return undefined;
}
