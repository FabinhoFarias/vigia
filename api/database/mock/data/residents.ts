import {
  computeBlindIndex,
  encryptSensitiveField,
} from "../../../core/adapters/security/field-cipher";
import type { RelationalRow } from "../relational-memory-database";

const linkStatuses = ["CONFIRMADO", "AMBIGUO", "INDISPONIVEL"] as const;
const feminineFirstNames = [
  "Ana",
  "Maria",
  "Francisca",
  "Luciana",
  "Juliana",
  "Camila",
  "Patrícia",
  "Aline",
  "Sandra",
  "Marta",
  "Rita",
  "Cláudia",
  "Adriana",
  "Amanda",
  "Bruna",
  "Carolina",
  "Daniela",
  "Elaine",
  "Érica",
  "Fátima",
  "Gabriela",
  "Isabel",
  "Jéssica",
  "Larissa",
  "Letícia",
  "Márcia",
  "Natália",
  "Priscila",
  "Renata",
  "Simone",
  "Tatiane",
  "Vanessa",
];
const masculineFirstNames = [
  "Antônio",
  "João",
  "José",
  "Raimundo",
  "Francisco",
  "Carlos",
  "Paulo",
  "Marcos",
  "Pedro",
  "Roberto",
  "Jorge",
  "André",
  "Wesley",
  "Alexandre",
  "Bruno",
  "Diego",
  "Everton",
  "Fábio",
  "Gustavo",
  "Leandro",
  "Marcelo",
  "Ricardo",
  "Tiago",
  "Wilson",
  "Adriano",
  "Alan",
  "Alberto",
  "Anderson",
  "Arthur",
  "Benedito",
  "César",
  "Daniel",
  "Edson",
  "Emerson",
  "Fernando",
  "Gilberto",
  "Hélio",
  "Igor",
  "Joaquim",
  "Lucas",
  "Manuel",
  "Nivaldo",
  "Otávio",
  "Rogério",
  "Samuel",
  "Sérgio",
  "Valter",
  "Vicente",
];
const feminineMiddleNames = [
  "Beatriz",
  "Rosa",
  "Helena",
  "Lúcia",
  "Aparecida",
  "Cristina",
  "Alice",
  "Cecília",
  "Estela",
  "Inês",
  "Lorena",
  "Teresa",
];
const masculineMiddleNames = [
  "Eduardo",
  "Felipe",
  "Henrique",
  "Luiz",
  "Miguel",
  "Rafael",
  "Vinícius",
  "Geraldo",
  "Augusto",
  "Davi",
  "Caio",
  "Renato",
];
const surnames = [
  "Silva",
  "Santos",
  "Oliveira",
  "Souza",
  "Pereira",
  "Costa",
  "Rodrigues",
  "Almeida",
  "Nascimento",
  "Lima",
  "Araújo",
  "Melo",
  "Barbosa",
  "Ribeiro",
  "Carvalho",
  "Ferreira",
  "Gomes",
  "Martins",
  "Lopes",
  "Rocha",
  "Cardoso",
  "Freitas",
  "Monteiro",
  "Moreira",
  "Mendes",
  "Batista",
  "Campos",
  "Cavalcante",
  "Queiroz",
  "Espíndola",
];

function realisticName(recordIndex: number) {
  const isFeminine = recordIndex % 2 === 0;
  const sequence = Math.floor(recordIndex / 2);
  const givenNames = isFeminine ? feminineFirstNames : masculineFirstNames;
  const middleNames = isFeminine ? feminineMiddleNames : masculineMiddleNames;
  const first = givenNames[sequence % givenNames.length];
  const middle =
    middleNames[Math.floor(sequence / givenNames.length) % middleNames.length];
  const surname =
    surnames[
      Math.floor(sequence / (givenNames.length * middleNames.length)) %
        surnames.length
    ];
  return `${first} ${middle} ${surname}`;
}

function cpfFor(recordIndex: number) {
  // A base decimal monotônica torna cada CPF único sem estado compartilhado.
  const base = String(500_000_000 + recordIndex).padStart(9, "0");
  const verifierDigit = (digits: string, initialWeight: number) => {
    const sum = [...digits].reduce(
      (total, digit, index) => total + Number(digit) * (initialWeight - index),
      0,
    );
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  const firstDigit = verifierDigit(base, 10);
  const secondDigit = verifierDigit(`${base}${firstDigit}`, 11);
  return `${base}${firstDigit}${secondDigit}`;
}

/** Gera moradores demonstrativos e entrega ao seed somente campos cifrados. */
export function createMockResidentRows(
  properties: readonly { id: string; municipalityId: string }[],
): RelationalRow[] {
  return properties.flatMap((property, propertyIndex) =>
    [0, 1].map((responsibleIndex) => {
      const recordIndex = propertyIndex * 2 + responsibleIndex;
      const cpf = cpfFor(recordIndex);
      const nome = realisticName(recordIndex);
      const cns = String(100_000_000_000_000 + recordIndex).padStart(15, "0");
      const telefone = `819000${String(recordIndex + 1).padStart(5, "0")}`;
      return {
        id: `morador-responsavel:${property.id}:${responsibleIndex + 1}`,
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
        status_vinculo_aps:
          linkStatuses[
            (propertyIndex + responsibleIndex) % linkStatuses.length
          ],
      };
    }),
  );
}
