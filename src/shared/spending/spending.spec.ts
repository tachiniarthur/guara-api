import { type TransactionForTotals, incomeEffect, spendingEffect } from "./spending";

const tx = (direction: "debit" | "credit", kind: TransactionForTotals["kind"]) => ({
  direction,
  kind,
  amountCents: 1_000,
});

describe("spendingEffect e incomeEffect", () => {
  it("compra, tarifa e outro em débito são gasto; estorno desconta", () => {
    expect(spendingEffect(tx("debit", "purchase"))).toBe(1_000);
    expect(spendingEffect(tx("debit", "fee"))).toBe(1_000);
    expect(spendingEffect(tx("debit", "other"))).toBe(1_000);
    expect(spendingEffect(tx("credit", "refund"))).toBe(-1_000);
  });

  it("transferência própria e pagamento de fatura ficam fora dos dois", () => {
    for (const direction of ["debit", "credit"] as const) {
      for (const kind of ["transfer_own", "card_bill_payment"] as const) {
        expect(spendingEffect(tx(direction, kind))).toBe(0);
        expect(incomeEffect(tx(direction, kind))).toBe(0);
      }
    }
  });

  it("receita: créditos de receita e de outro", () => {
    expect(incomeEffect(tx("credit", "income"))).toBe(1_000);
    expect(incomeEffect(tx("credit", "other"))).toBe(1_000);
    expect(incomeEffect(tx("credit", "refund"))).toBe(0);
    expect(incomeEffect(tx("debit", "income"))).toBe(0);
  });
});
