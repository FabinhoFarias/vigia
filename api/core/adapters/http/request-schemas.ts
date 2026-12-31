import { z } from "zod";

const shortText = z.string().trim().max(500);
const nonNegativeValue = z.union([
  z.number().finite().min(0),
  z.string().regex(/^\d+(?:[.,]\d+)?$/),
]);

export const assignmentBodySchema = z
  .object({
    quarteiraoId: z.string().min(1).max(120),
    aceId: z.string().min(1).max(120).nullable(),
    cicloId: z.string().min(1).max(120),
  })
  .strict();

export const visitBodySchema = z
  .object({
    imovelId: z.string().min(1).max(120),
    cicloId: z.string().min(1).max(120),
    // Campos legados são aceitos na entrada, mas removidos pelo parse; autoria
    // e prefeitura sempre vêm do token validado no handler.
    municipalityId: z.string().max(120).optional(),
    aceId: z.string().max(120).optional(),
    operationUuid: z
      .string()
      .regex(/^[A-Za-z0-9._:-]{1,100}$/)
      .optional(),
    atividade: z.enum(["LI", "LI_T", "PE", "T", "DF", "PVE"]).optional(),
    dataAtividade: z.string().date().optional(),
    dataAtividadeBr: z.string().max(10).optional(),
    horaEntrada: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
    acesso: z.enum(["REALIZADO", "RECUSA", "FECHADO"]).optional(),
    tipoVisita: z.enum(["N", "R"]).optional(),
    supervisor: shortText.optional(),
    quarteirao: nonNegativeValue.optional(),
    sequenciaQuarteirao: nonNegativeValue.optional(),
    lado: shortText.optional(),
    logradouro: shortText.optional(),
    numero: shortText.optional(),
    sequenciaNumero: nonNegativeValue.optional(),
    complemento: shortText.optional(),
    deposito_A1: nonNegativeValue.optional(),
    deposito_A2: nonNegativeValue.optional(),
    deposito_B: nonNegativeValue.optional(),
    deposito_C: nonNegativeValue.optional(),
    deposito_D1: nonNegativeValue.optional(),
    deposito_D2: nonNegativeValue.optional(),
    deposito_E: nonNegativeValue.optional(),
    imovelInspecionado: z.enum(["S", "N"]).optional(),
    imovelDesocupado: z.enum(["S", "N"]).optional(),
    amostraInicial: nonNegativeValue.optional(),
    amostraFinal: nonNegativeValue.optional(),
    quantidadeTubitos: nonNegativeValue.optional(),
    depositosEliminados: nonNegativeValue.optional(),
    imovelTratado: z.enum(["S", "N"]).optional(),
    larvicida1Tipo: shortText.optional(),
    larvicida1Quantidade: nonNegativeValue.optional(),
    larvicida1Depositos: nonNegativeValue.optional(),
    larvicida2Tipo: shortText.optional(),
    larvicida2Quantidade: nonNegativeValue.optional(),
    larvicida2Depositos: nonNegativeValue.optional(),
    perifocalTipo: shortText.optional(),
    perifocalCargas: nonNegativeValue.optional(),
    observacoes: z.string().max(4000).optional(),
    versaoFormulario: z.string().max(30).optional(),
  })
  .strict()
  .superRefine((visit, context) => {
    const fields = visit as Record<string, unknown>;
    const number = (value: unknown) => {
      const parsed =
        typeof value === "string" ? Number(value.replace(",", ".")) : value;
      return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : 0;
    };
    const chemicalFields = [
      ["larvicida1Tipo", "larvicida1Quantidade", "larvicida1Depositos"],
      ["larvicida2Tipo", "larvicida2Quantidade", "larvicida2Depositos"],
      ["perifocalTipo", "perifocalCargas"],
    ] as const;
    for (const [productField, ...quantityFields] of chemicalFields) {
      const product = String(fields[productField] ?? "").trim();
      const quantities = quantityFields.map((field) => number(fields[field]));
      if (!product && quantities.some((quantity) => quantity > 0)) {
        context.addIssue({
          code: "custom",
          path: [productField],
          message: "Informe o insumo aplicado.",
        });
      }
      if (product && quantities.every((quantity) => quantity <= 0)) {
        context.addIssue({
          code: "custom",
          path: [quantityFields[0]],
          message: "Informe uma quantidade positiva para o insumo selecionado.",
        });
      }
    }
    if (visit.acesso === "RECUSA" || visit.acesso === "FECHADO") {
      const inspection = ["A1", "A2", "B", "C", "D1", "D2", "E"].some(
        (type) => number(fields[`deposito_${type}`]) > 0,
      );
      const treatment = chemicalFields.some(
        ([product, ...quantities]) =>
          String(fields[product] ?? "").trim() ||
          quantities.some((field) => number(fields[field]) > 0),
      );
      const sampling = [
        "amostraInicial",
        "amostraFinal",
        "quantidadeTubitos",
      ].some((field) => number(fields[field]) > 0);
      if (
        inspection ||
        treatment ||
        sampling ||
        fields.imovelInspecionado === "S" ||
        fields.imovelTratado === "S"
      ) {
        context.addIssue({
          code: "custom",
          path: ["acesso"],
          message:
            "Visitas recusadas ou fechadas não podem registrar inspeção, coleta ou tratamento.",
        });
      }
    }
  });

export const occurrenceBodySchema = z
  .object({
    tipo: z.string().trim().min(1).max(80),
    municipalityId: z.string().max(120).optional(),
    visitId: z.string().max(120).optional(),
    descricao: z.string().trim().max(2000).optional(),
    categoria: z.string().trim().max(80).optional(),
    local: z.string().trim().max(500).optional(),
    risco: z.enum(["BAIXO", "MEDIO", "ALTO"]).optional(),
  })
  .strict();

export const attachmentBodySchema = z
  .object({
    nome: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .refine((value) => !/[\\/\u0000-\u001f]/.test(value), {
        message:
          "O nome do arquivo não pode conter caminho ou caracteres de controle.",
      }),
    municipalityId: z.string().max(120).optional(),
    visitId: z.string().max(120).optional(),
    referenciaExterna: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/),
    checksumSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .optional(),
    tipoMime: z.enum(["image/jpeg", "image/png", "image/webp"]),
    tamanhoBytes: z
      .number()
      .int()
      .positive()
      .max(5 * 1024 * 1024),
    descricao: z.string().trim().max(500).optional(),
  })
  .strict();

export const returnBodySchema = z
  .object({
    imovelId: z.string().min(1).max(120),
    cicloId: z.string().min(1).max(120),
    municipalityId: z.string().max(120).optional(),
    aceId: z.string().max(120).optional(),
    motivo: z.enum(["RECUSA", "FECHADO", "RETORNO", "OUTRO"]),
    observacao: z.string().trim().max(2000).optional(),
    dataPrevista: z.string().date().optional(),
    visitaId: z.string().min(1).max(120).optional(),
  })
  .strict();

export const synchronizationBodySchema = z
  .object({
    operationUuid: z
      .string()
      .regex(/^[A-Za-z0-9._:-]{1,100}$/)
      .optional(),
    tipo: z.string().trim().max(80).optional(),
    entidade: z.string().trim().max(80).optional(),
    registroId: z.string().trim().max(120).optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
    status: z
      .enum(["PENDENTE", "ENVIANDO", "SINCRONIZADO", "CONFLITO", "REJEITADO"])
      .optional(),
  })
  .strict();

export const sampleResultBodySchema = z
  .object({
    resultado: z.enum(["POSITIVO", "NEGATIVO", "INCONCLUSIVO"]),
    observacao: z.string().max(2000).optional(),
  })
  .strict();

export const cycleBodySchema = z
  .object({
    nome: z.string().trim().min(1).max(120),
    inicio: z.string().date(),
    fim: z.string().date(),
    modalidades: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
    observacao: z.string().trim().max(1000).optional(),
  })
  .strict();

export const cycleActionBodySchema = z
  .object({
    titulo: z.string().trim().min(1).max(160),
    descricao: z.string().trim().max(2000).optional(),
    bairroId: z.string().min(1).max(120).optional(),
    territorioId: z.string().min(1).max(120).optional(),
    aceId: z.string().min(1).max(120).optional(),
    tipo: z.string().trim().min(1).max(60),
    dataInicio: z.string().date().optional(),
    dataFim: z.string().date().optional(),
  })
  .strict();

export const sampleReceiptBodySchema = z
  .object({
    recebidaEm: z.string().datetime().optional(),
    observacao: z.string().trim().max(1000).optional(),
  })
  .strict();

export const sampleAnalysisBodySchema = z
  .object({
    observacao: z.string().trim().max(1000).optional(),
  })
  .strict();

export const stockMovementBodySchema = z
  .object({
    produtoId: z.string().min(1).max(120),
    tipo: z.enum(["ENTRADA", "SAIDA", "AJUSTE"]),
    quantidade: z.number().finite().positive(),
    data: z.string().date().optional(),
    observacao: z.string().trim().max(1000).optional(),
  })
  .strict();

export const sanitationBodySchema = z
  .object({
    tipo: z.string().trim().min(1).max(120),
    endereco: z.string().trim().min(1).max(500),
    territorioId: z.string().min(1).max(120),
    responsavel: z.string().trim().min(1).max(160),
    prazo: z.string().date(),
    observacoes: z.string().trim().max(2000).optional(),
    risco: z.enum(["BAIXO", "MEDIO", "ALTO"]).optional(),
  })
  .strict();

export const sanitationStatusBodySchema = z
  .object({
    status: z.enum(["ABERTO", "EM_TRATATIVA", "RESOLVIDO"]),
    observacao: z.string().trim().max(1000).optional(),
  })
  .strict();

export const createTaskBodySchema = z
  .object({
    cycleId: z.string().trim().min(1).max(120),
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().min(1).max(2000),
    assigneeId: z.string().trim().min(1).max(120),
    dueDate: z.string().date(),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]),
    originType: z
      .enum([
        "CYCLE_ACTION",
        "VISIT_RETURN",
        "REPORT_REVIEW",
        "TERRITORY_DIVERGENCE",
      ])
      .optional(),
    originId: z.string().trim().min(1).max(160).optional(),
  })
  .strict();

export const taskReviewBodySchema = z
  .object({
    decision: z.enum(["APPROVE", "RETURN"]),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.decision === "RETURN" && !input.note?.trim())
      context.addIssue({
        code: "custom",
        path: ["note"],
        message: "Informe o motivo da devolução para ajuste.",
      });
  });

export const residentPrivacyPolicyBodySchema = z
  .object({
    exibirDadosMoradorParaAce: z.boolean(),
    mascararCpfParaAce: z.boolean(),
    horarioInicio: z.string().regex(/^\d{2}:\d{2}$/),
    horarioFim: z.string().regex(/^\d{2}:\d{2}$/),
    diasPermitidos: z
      .array(z.enum(["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"]))
      .min(1)
      .max(7),
    fusoHorario: z.string().min(1).max(80),
    vigenciaAtiva: z.boolean(),
    excecoesAceIds: z.array(z.string().trim().min(1).max(120)).max(200),
  })
  .strict()
  .superRefine((policy, context) => {
    const validMinute = (time: string) => {
      const [hour, minute] = time.split(":").map(Number);
      return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
    };
    if (!validMinute(policy.horarioInicio))
      context.addIssue({
        code: "custom",
        path: ["horarioInicio"],
        message: "Horário inválido.",
      });
    if (!validMinute(policy.horarioFim))
      context.addIssue({
        code: "custom",
        path: ["horarioFim"],
        message: "Horário inválido.",
      });
    if (policy.horarioInicio >= policy.horarioFim)
      context.addIssue({
        code: "custom",
        path: ["horarioFim"],
        message: "O fim do expediente deve ser posterior ao início.",
      });
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: policy.fusoHorario });
    } catch {
      context.addIssue({
        code: "custom",
        path: ["fusoHorario"],
        message: "Fuso horário inválido.",
      });
    }
    if (new Set(policy.excecoesAceIds).size !== policy.excecoesAceIds.length)
      context.addIssue({
        code: "custom",
        path: ["excecoesAceIds"],
        message: "Não repita ACEs na lista de exceções.",
      });
  });

export const manualFormBodySchema = visitBodySchema.safeExtend({
  aceId: z.string().min(1).max(120),
});
