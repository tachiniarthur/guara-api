import { PLANS } from "@/shared/plans";
import { generateBanking, type SeedBanking } from "./banking";
import { PERSONAS, cpfFrom } from "./personas";
import { generateDemoPortfolio } from "./portfolio";
import { createRandom } from "./random";

const today = "2026-11-16";

function summarize(banking: SeedBanking) {
  const byMonth = new Map<string, { income: number; spend: number }>();
  for (const t of banking.transactions) {
    if (t.status !== "posted") continue;
    const row = byMonth.get(t.occurredOn.slice(0, 7)) ?? { income: 0, spend: 0 };
    if (t.kind === "income") row.income += t.amountCents;
    if (t.direction === "debit" && (t.kind === "purchase" || t.kind === "fee"))
      row.spend += t.amountCents;
    if (t.kind === "refund") row.spend -= t.amountCents;
    byMonth.set(t.occurredOn.slice(0, 7), row);
  }
  return byMonth;
}

describe("personas", () => {
  it("chaves, e-mails, sementes e CPFs são únicos e os CPFs têm dígitos válidos", () => {
    for (const field of ["key", "email", "seed", "cpf", "phone"] as const) {
      expect(new Set(PERSONAS.map((p) => p[field])).size).toBe(PERSONAS.length);
    }
    for (const persona of PERSONAS) {
      expect(persona.cpf).toHaveLength(11);
      expect(cpfFrom(persona.cpf.slice(0, 9))).toBe(persona.cpf);
    }
  });

  if (process.env.PERSONA_DEBUG) {
    it("resumo (debug)", () => {
      for (const persona of PERSONAS) {
        if (!persona.banking) continue;
        const random = createRandom(persona.seed);
        const banking = generateBanking(today, random, persona.banking);
        const months = summarize(banking);
        const rows = [...months.entries()].slice(1, -1);
        const avg = (f: (r: { income: number; spend: number }) => number) =>
          Math.round(rows.reduce((s, [, r]) => s + f(r), 0) / Math.max(rows.length, 1) / 100);
        console.log(
          persona.key,
          "meses",
          months.size,
          "renda/mês",
          avg((r) => r.income),
          "gasto/mês",
          avg((r) => r.spend),
          "saldos",
          Object.fromEntries(
            Object.entries(banking.balances).map(([k, v]) => [k, Math.round(v / 100)]),
          ),
          "tx",
          banking.transactions.length,
        );
      }
    });
  }

  it.each(PERSONAS.filter((p) => p.banking))(
    "$key: histórico de $banking.months meses, coerente e sem lançamentos no futuro",
    (persona) => {
      const banking = generateBanking(today, createRandom(persona.seed), persona.banking!);
      const months = summarize(banking);
      // O mês atual entra (parcial) e o primeiro mês é inteiro.
      expect(months.size).toBe(persona.banking!.months);
      for (const t of banking.transactions) {
        expect(t.occurredOn <= today).toBe(true);
        expect(t.amountCents).toBeGreaterThan(0);
      }
      for (const [key, balance] of Object.entries(banking.balances)) {
        if (!key.endsWith("card")) expect(balance).toBeGreaterThanOrEqual(0);
      }
      const accounts = new Set(banking.banks.flatMap((b) => b.accounts.map((a) => a.key)));
      for (const t of banking.transactions) expect(accounts.has(t.account)).toBe(true);
      // Determinismo: a mesma semente e o mesmo dia dão o mesmo conjunto.
      expect(generateBanking(today, createRandom(persona.seed), persona.banking!)).toEqual(banking);
    },
  );

  it.each(PERSONAS)("$key: os dados cabem nos limites do plano $plan", (persona) => {
    const limits = PLANS[persona.plan].limits;
    const banks = persona.banking ? generateBanking(today, createRandom(1), persona.banking) : null;
    expect(banks?.banks.length ?? 0).toBeLessThanOrEqual(limits.bankConnections);
    if (!persona.portfolio) return;
    expect(persona.portfolio.budgets).toBeLessThanOrEqual(limits.budgets ?? Infinity);
    expect(persona.portfolio.priceAlerts).toBeLessThanOrEqual(limits.priceAlerts ?? Infinity);
    expect(persona.portfolio.goals).toBeLessThanOrEqual(limits.maxGoals);
    if (!limits.savedSimulations) expect(persona.portfolio.simulations).toBe(0);
    expect(persona.usage.aiQuestions).toBeLessThanOrEqual(limits.aiQuestionsPerMonth);
    if (limits.simulationRunsPerMonth !== null)
      expect(persona.usage.simulationRuns).toBeLessThanOrEqual(limits.simulationRunsPerMonth);
  });

  it.each(PERSONAS.filter((p) => p.portfolio))("$key: carteira coerente", (persona) => {
    const portfolio = generateDemoPortfolio(today, createRandom(persona.seed), persona.portfolio!);
    expect(portfolio.goals).toHaveLength(persona.portfolio!.goals);
    expect(portfolio.priceAlerts.length).toBeLessThanOrEqual(persona.portfolio!.priceAlerts);
    expect(portfolio.budgets.length).toBeLessThanOrEqual(persona.portfolio!.budgets);
    expect(portfolio.simulations).toHaveLength(persona.portfolio!.simulations);
    expect(portfolio.snapshots.length).toBeLessThanOrEqual(
      Math.round(persona.portfolio!.months * 30.4),
    );
    for (const position of portfolio.positions) {
      expect(position.costCents).toBeGreaterThan(0);
      expect(position.manualValueCents).toBeGreaterThan(0);
      for (const movement of position.movements) {
        expect(movement.occurredOn <= today).toBe(true);
      }
    }
  });
});
