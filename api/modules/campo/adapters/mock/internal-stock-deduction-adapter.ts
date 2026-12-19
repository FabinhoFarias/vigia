import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type {
  DoseMinistrada,
  StockDeductionPort,
} from "../../application/stock-deduction-port";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };

/** Abate o saldo no mesmo banco/transação da visita; saldo negativo vira conciliação. */
export class InternalStockDeductionAdapter implements StockDeductionPort {
  constructor(private readonly database: InMemoryMockDatabase) {}

  async registrarDose(dose: DoseMinistrada): Promise<void> {
    if (!dose.produtoId) return;
    const database = this.database.relational;
    const produto = database.findById<Row>(
      "produto_insumo",
      dose.produtoId,
      dose.prefeituraId,
    );
    if (!produto) return;
    const saldoAnterior = Number(produto.saldo ?? 0);
    const saldoAtual = saldoAnterior - dose.quantidadeDoses;
    database.update("produto_insumo", produto.id, dose.prefeituraId, {
      saldo: saldoAtual,
    });
    database.insert("movimentacao_estoque", dose.prefeituraId, {
      id: `mov-dose:${dose.prefeituraId}:${dose.operationUuid}`,
      prefeitura_id: dose.prefeituraId,
      produto_id: produto.id,
      autor_id: dose.responsavelId,
      tipo: "SAIDA_CAMPO",
      quantidade: dose.quantidadeDoses,
      saldoAnterior,
      saldoAtual,
      unidade: dose.unidadeMedida,
      observacao: `Dose ministrada na visita ${dose.visitaId}`,
      data: dose.ocorridoEm.slice(0, 10),
      origem: "CAMPO",
      operation_uuid: dose.operationUuid,
    });
    if (saldoAtual < 0) {
      database.insert("pendencia_campo", dose.prefeituraId, {
        id: `pendencia-saldo:${dose.prefeituraId}:${dose.operationUuid}:${dose.insumoCodigo}`,
        prefeitura_id: dose.prefeituraId,
        visita_origem_id: dose.visitaId,
        imovel_id: dose.imovelId,
        responsavel_id: dose.responsavelId,
        tipo: "SALDO_DIVERGENTE",
        motivo:
          "O saldo ficou negativo após registrar uma dose ministrada offline.",
        saldo_anterior: saldoAnterior,
        quantidade_consumida: dose.quantidadeDoses,
        saldo_resultante: saldoAtual,
        status: "PENDENTE_CONCILIACAO",
        createdAt: dose.ocorridoEm,
      });
    }
  }
}
