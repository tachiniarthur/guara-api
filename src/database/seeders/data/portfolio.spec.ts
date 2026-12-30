import { generateBanking } from "./banking/generate-banking";
import { generateDemoPortfolio } from "./portfolio";
import { createRandom } from "./random";

const today = "2026-11-06";

describe("dados dos seeders (sorteados)", () => {
  it("a mesma semente dá o mesmo conjunto; outra semente, outro", () => {
    const a = generateDemoPortfolio(today, createRandom(7));
    expect(generateDemoPortfolio(today, createRandom(7))).toEqual(a);
    expect(generateDemoPortfolio(today, createRandom(8))).not.toEqual(a);
    expect(generateBanking(today, createRandom(7))).toEqual(
      generateBanking(today, createRandom(7)),
    );
  });

  it.each([1, 2, 3, 4, 5])(
    "carteira (semente %i): custos, quantidades e ligações coerentes",
    (seed) => {
      const data = generateDemoPortfolio(today, createRandom(seed));
      expect(data.positions.length).toBeGreaterThanOrEqual(14);
      const catalog = new Set(data.catalog.map((c) => c.symbol));
      const keys = new Set(data.positions.map((p) => p.key));
      expect(keys.size).toBe(data.positions.length);
      for (const position of data.positions) {
        expect(position.movements.every((m) => m.occurredOn <= today && m.amountCents > 0)).toBe(
          true,
        );
        expect(Number(position.quantity)).toBeGreaterThan(0);
        if (position.symbol) {
          expect(catalog.has(position.symbol)).toBe(true);
          const net = position.movements.reduce(
            (s, m) => s + (m.kind === "contribution" ? 1 : -1) * Number(m.quantity),
            0,
          );
          expect(String(net)).toBe(position.quantity);
        } else {
          expect(position.quantity).toBe("1");
          expect(position.costCents).toBe(
            position.movements.reduce((s, m) => s + m.amountCents, 0),
          );
        }
      }
      for (const goal of data.goals) {
        if (goal.progress.source === "positions") {
          for (const key of goal.progress.positions) expect(keys.has(key)).toBe(true);
        }
      }
      for (const alert of data.priceAlerts) {
        expect(catalog.has(alert.symbol)).toBe(true);
        expect(alert.direction === "buy" ? alert.factor < 1 : alert.factor > 1).toBe(true);
      }
      expect(data.priceAlerts.filter((a) => a.triggered)).toHaveLength(1);
      expect(data.snapshots).toHaveLength(730);
      expect(data.snapshots.at(-1)!.snapshotDate).toBe("2026-11-05");
      for (const s of data.snapshots)
        expect(s.totalCents).toBe(s.investedValueCents + s.belongingsNetCents);
    },
  );

  it("as fotos do patrimônio saem do custo de hoje: o que foi vendido não conta mais", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const data = generateDemoPortfolio(today, createRandom(seed));
      const cost = data.positions.reduce((sum, position) => sum + position.costCents, 0);
      // O preço médio é arredondado: a diferença é de centavos por cota.
      const shares = data.positions.reduce((sum, position) => sum + Number(position.quantity), 0);
      expect(Math.abs(data.snapshots.at(-1)!.costCents - cost)).toBeLessThanOrEqual(shares);
    }
  });

  it.each([1, 2, 3, 4, 5])("bancos (semente %i): 12 meses, saldos e faturas coerentes", (seed) => {
    const { banks, transactions, balances, bills, recentFrom } = generateBanking(
      today,
      createRandom(seed),
    );
    expect(banks).toHaveLength(2);
    expect(new Set(banks.map((b) => b.institution)).size).toBe(2);
    expect(transactions.every((t) => t.occurredOn <= today && t.amountCents > 0)).toBe(true);
    expect(transactions[0]!.occurredOn.slice(0, 7)).toBe("2025-12");
    expect(new Set(transactions.map((t) => t.providerTransactionId)).size).toBe(
      transactions.length,
    );
    // Contas nunca negativas; cartões com fatura fechada por mês.
    for (const bank of banks) {
      for (const account of bank.accounts) {
        if (account.type !== "credit_card") expect(balances[account.key]).toBeGreaterThan(0);
      }
    }
    expect(Object.values(bills).every((list) => list.every((b) => b.totalCents > 0))).toBe(true);
    // Parcelas somam o total da compra.
    const installments = transactions.filter((t) => t.installmentTotal);
    const byPurchase = new Map<string, number>();
    for (const t of installments) {
      byPurchase.set(
        `${t.description}|${t.purchasedOn}`,
        (byPurchase.get(`${t.description}|${t.purchasedOn}`) ?? 0) + t.amountCents,
      );
    }
    for (const t of installments.filter((i) => i.installmentNumber === i.installmentTotal)) {
      expect(byPurchase.get(`${t.description}|${t.purchasedOn}`)).toBe(t.purchaseTotalCents);
    }
    // Variedade: entradas, saídas de várias categorias, estornos, pendentes e recentes.
    const kinds = new Set<string>(transactions.map((t) => t.kind));
    for (const kind of [
      "income",
      "purchase",
      "fee",
      "refund",
      "transfer_own",
      "card_bill_payment",
    ]) {
      expect(kinds.has(kind)).toBe(true);
    }
    expect(new Set(transactions.map((t) => t.providerCategory)).size).toBeGreaterThanOrEqual(15);
    expect(transactions.some((t) => t.status === "pending")).toBe(true);
    expect(transactions.filter((t) => t.occurredOn >= recentFrom).length).toBeGreaterThan(10);
  });
});
