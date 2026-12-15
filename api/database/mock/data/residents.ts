import {
  computeBlindIndex,
  encryptSensitiveField,
} from "../../../core/adapters/security/field-cipher";
import type { RelationalRow } from "../relational-memory-database";

const linkStatuses = ["CONFIRMADO", "AMBIGUO", "INDISPONIVEL"] as const;

/** Gera moradores demonstrativos e entrega ao seed somente campos cifrados. */
export function createMockResidentRows(
  properties: readonly { id: string; municipalityId: string }[],
): RelationalRow[] {
  return properties.map((property, index) => {
    const sequence = String(index + 1).padStart(7, "0");
    const cpf = String(index + 1).padStart(11, "0");
    const nome = `Morador demonstrativo ${sequence}`;
    const cns = String(index + 1).padStart(15, "0");
    const telefone = `819000${String(index + 1).padStart(5, "0")}`;
    return {
      id: `morador-responsavel:${property.id}`,
      prefeitura_id: property.municipalityId,
      imovel_id: property.id,
      nome_completo_cifrado: encryptSensitiveField(
        nome,
        property.municipalityId,
      ),
      cpf_cifrado: encryptSensitiveField(cpf, property.municipalityId),
      cns_cifrado: encryptSensitiveField(cns, property.municipalityId),
      telefone_cifrado: encryptSensitiveField(
        telefone,
        property.municipalityId,
      ),
      cpf_blind_index: computeBlindIndex(cpf, property.municipalityId),
      status_vinculo_aps: linkStatuses[index % linkStatuses.length],
    };
  });
}
