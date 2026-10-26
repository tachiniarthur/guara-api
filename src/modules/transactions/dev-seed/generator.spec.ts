import { spendingEffect } from "@/shared/spending";
import { generateDevSeed } from "./generator";

const TODAY = "2026-10-26";

describe("generateDevSeed", () => {
  const data = generateDevSeed(TODAY);
  const txs = data.transactions;
  const by = (text: string) => txs.filter((tx) => tx.description.includes(text));

  it("é determinístico para a mesma data", () => {
    expect(generateDevSeed(TODAY)).toEqual(data);
    expect(generateDevSeed("2026-10-27").transactions.length).not.toBe(0);
  });

  it("cobre uns 6 meses até a data, com ids únicos", () => {
    const days = txs.map((tx) => tx.occurredOn).sort();
    expect(days[0]! >= "2026-04-26").toBe(true);
    expect(days.at(-1)! <= TODAY).toBe(true);
    expect(new Set(txs.map((tx) => tx.providerTransactionId)).size).toBe(txs.length);
    expect(txs.every((tx) => Number.isInteger(tx.amountCents) && tx.amountCents > 0)).toBe(true);
  });

  it("tem salário, contas fixas, fatura paga, transferência própria e tarifa", () => {
    expect(by("SALARIO").length).toBeGreaterThanOrEqual(6);
    expect(by("SALARIO").every((tx) => tx.direction === "credit" && tx.kind === "income")).toBe(
      true,
    );
    expect(by("ALUGUEL").length).toBeGreaterThanOrEqual(6);
    expect(by("ENEL").length).toBeGreaterThanOrEqual(6);
    expect(by("PAGAMENTO FATURA").length).toBeGreaterThanOrEqual(5);
    expect(by("PAGAMENTO RECEBIDO").map((tx) => tx.amountCents)).toEqual(
      by("PAGAMENTO FATURA").map((tx) => tx.amountCents),
    );
    expect(by("POUPANCA").every((tx) => tx.kind === "transfer_own")).toBe(true);
    expect(by("TARIFA").every((tx) => tx.kind === "fee")).toBe(true);
  });

  it("assinaturas no cartão, com aumento de preço da Netflix e da academia, e uma anual", () => {
    const netflix = by("NETFLIX").map((tx) => tx.amountCents);
    expect(netflix.length).toBeGreaterThanOrEqual(6);
    expect(new Set(netflix)).toEqual(new Set([3_990, 4_490]));
    expect(netflix.indexOf(4_490)).toBeGreaterThan(netflix.lastIndexOf(3_990));
    expect(new Set(by("SMART FIT").map((tx) => tx.amountCents))).toEqual(new Set([9_990, 11_990]));
    expect(by("AMAZON PRIME ANUAL")).toHaveLength(1);
    expect(by("SPOTIFY").every((tx) => tx.account === "card")).toBe(true);
  });

  it("gastos variáveis e um estorno", () => {
    for (const text of ["PAO DE ACUCAR", "IFOOD", "UBER", "POSTO SHELL", "DROGASIL", "PADARIA"]) {
      expect(by(text).length).toBeGreaterThan(0);
    }
    const refunds = txs.filter((tx) => tx.kind === "refund");
    expect(refunds).toHaveLength(1);
    expect(refunds[0]!.direction).toBe("credit");
  });

  it("três compras fora do padrão nas últimas 2 semanas, e só lá", () => {
    const recent = txs.filter((tx) => tx.occurredOn >= data.recentFrom);
    expect(data.recentFrom).toBe("2026-10-13");
    // Valor: mercado muito acima do normal.
    const groceries = by("PAO DE ACUCAR").map((tx) => tx.amountCents);
    const bigOne = recent.find((tx) => tx.amountCents === 180_000);
    expect(bigOne?.description).toContain("PAO DE ACUCAR");
    expect(Math.max(...groceries.filter((amount) => amount !== 180_000))).toBeLessThan(60_000);
    // Madrugada: só a compra fora do padrão tem hora entre 0h e 5h (SP = UTC−3).
    const night = txs.filter((tx) => {
      if (!tx.occurredAt) return false;
      const hour = (tx.occurredAt.getUTCHours() + 21) % 24;
      return hour < 5;
    });
    expect(night).toHaveLength(1);
    expect(night[0]!.occurredOn >= data.recentFrom).toBe(true);
    // Categoria nova: pet shop só aparece uma vez, nas últimas 2 semanas.
    expect(by("PETZ")).toHaveLength(1);
    expect(by("PETZ")[0]!.occurredOn >= data.recentFrom).toBe(true);
  });

  it("saldos: corrente pelos lançamentos e fatura aberta do mês atual", () => {
    const cardThisMonth = txs
      .filter((tx) => tx.account === "card" && tx.occurredOn.startsWith("2026-10"))
      .filter((tx) => tx.kind !== "card_bill_payment")
      .reduce((total, tx) => total + spendingEffect(tx), 0);
    expect(data.balances.card).toBe(cardThisMonth);
    expect(Number.isInteger(data.balances.checking)).toBe(true);
  });
});
