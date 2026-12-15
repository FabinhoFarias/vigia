const sanitationHistory = [3, 4, 5].flatMap((cycle) => {
  const startMonth = cycle === 3 ? "05" : cycle === 4 ? "07" : "09";
  const descriptions =
    cycle === 4
      ? [
          "Ponto estratégico com recipientes expostos",
          "Área de descarte irregular próxima a imóvel especial",
        ]
      : cycle === 3
        ? [
            "Acúmulo de recipientes com água parada",
            "Terreno com focos de mosquito",
          ]
        : [
            "Reservatório sem vedação adequada",
            "Caixa d'água com tampa danificada",
          ];
  return descriptions.map((tipo, index) => ({
    id: `san-historico-ciclo-2026-${cycle}-${index + 1}`,
    municipalityId: "lagoa-de-itaenga",
    cicloId: `ciclo-2026-${cycle}`,
    tipo,
    endereco: `Rua Demonstrativa ${cycle}-${index + 1}`,
    bairro: ["Centro", "Nova Itaenga", "Salinas"][index],
    responsavel:
      cycle === 4 ? "Secretaria de Serviços Urbanos" : "Vigilância Ambiental",
    prazo: `2026-${startMonth}-${String(18 + index).padStart(2, "0")}`,
    criadoEm: `2026-${startMonth}-${String(10 + index).padStart(2, "0")}T10:00:00-03:00`,
    status: index === 0 ? "RESOLVIDO" : "EM_TRATATIVA",
    observacoes: "Registro demonstrativo associado ao ciclo epidemiológico.",
    agravos:
      cycle === 4
        ? ["Ponto estratégico", "Recipientes expostos"]
        : ["Água parada"],
  }));
});

export const mockSanitation = [
  ...sanitationHistory,
  {
    id: "san-001",
    municipalityId: "lagoa-de-itaenga",
    tipo: "Depósito de lixo a céu aberto",
    endereco: "Rua das Palmeiras, s/n",
    bairro: "Centro",
    responsavel: "Secretaria de Serviços Urbanos",
    prazo: "2026-11-28",
    status: "EM_TRATATIVA",
    observacoes: "Coleta programada e vistoria do ACE solicitadas.",
    agravos: ["Água parada", "Resíduos acumulados"],
  },
  {
    id: "san-002",
    municipalityId: "lagoa-de-itaenga",
    tipo: "Água parada em terreno baldio",
    endereco: "Travessa do Sol, 145",
    bairro: "Nova Itaenga",
    responsavel: "Vigilância Ambiental",
    prazo: "2026-11-26",
    status: "ABERTO",
    observacoes: "Necessária notificação do proprietário.",
    agravos: ["Água parada", "Terreno sem manutenção"],
  },
  {
    id: "san-003",
    municipalityId: "lagoa-de-itaenga",
    tipo: "Caixa d'água sem vedação",
    endereco: "Rua do Açude, 62",
    bairro: "Salinas",
    responsavel: "Equipe de Endemias",
    prazo: "2026-11-24",
    status: "RESOLVIDO",
    observacoes: "Vedação realizada durante a visita do ciclo atual.",
    agravos: ["Recipiente sem vedação"],
  },
  {
    id: "san-004",
    municipalityId: "lagoa-de-itaenga",
    tipo: "Pneus acumulando água",
    endereco: "Sítio Camboa, km 2",
    bairro: "Sítio Camboa",
    responsavel: "Secretaria de Meio Ambiente",
    prazo: "2026-12-02",
    status: "ABERTO",
    observacoes: "Aguardando remoção dos pneus.",
    agravos: ["Pneus expostos", "Água parada"],
  },
  {
    id: "san-005",
    municipalityId: "lagoa-de-itaenga",
    tipo: "Canaleta obstruída",
    endereco: "Rua São Sebastião, 310",
    bairro: "São Sebastião",
    responsavel: "Secretaria de Obras",
    prazo: "2026-11-30",
    status: "EM_TRATATIVA",
    observacoes: "Ordem de serviço registrada.",
    agravos: ["Canaleta obstruída", "Água parada"],
  },
];
const recifeNeighborhoods = ["Boa Viagem", "Casa Amarela", "Várzea", "Ibura"];
export const mockRecifeSanitation = mockSanitation.map((item, index) => ({
  ...item,
  id: `recife-san-${String(index + 1).padStart(3, "0")}`,
  municipalityId: "recife",
  ...("cicloId" in item && item.cicloId
    ? {
        cicloId: String(item.cicloId).replace(
          "ciclo-2026-",
          "recife-ciclo-2026-",
        ),
      }
    : {}),
  bairro: recifeNeighborhoods[index % recifeNeighborhoods.length],
}));
