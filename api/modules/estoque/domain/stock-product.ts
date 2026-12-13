export interface StockProduct {
  id: string;
  municipalityId: string;
  code: string;
  name: string;
  unit: string;
  balance: number;
}

export function saldoAposAplicacao(saldoAtual: number, doses: number): number {
  if (!Number.isFinite(saldoAtual) || !Number.isFinite(doses) || doses < 0) {
    throw new RangeError(
      "Saldo e quantidade de doses devem ser números válidos.",
    );
  }
  return saldoAtual - doses;
}
