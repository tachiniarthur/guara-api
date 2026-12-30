import type { SpendingScreenResponse } from "@/shared/schemas";
import { type SpendingSources, toSpendingScreen } from "./spending-screen.mapper";

const now = new Date("2026-11-05T15:00:00-03:00");

function daily(month: string, spentCents: number[], daysInMonth = 30) {
  return {
    hasAccounts: true,
    month,
    daysInMonth,
    throughDay: spentCents.length,
    days: spentCents.map((spent, index) => ({ day: index + 1, incomeCents: 0, spentCents: spent })),
  };
}

/** Só os campos que a tela lê; o resto do contrato de cada rota não importa aqui. */
const sources = {
  daily: daily("2026-11", [10_000, 0, 20_000, 0, 30_000]),
  previousDaily: [
    daily(
      "2026-10",
      Array.from({ length: 31 }, () => 10_000),
      31,
    ),
    daily(
      "2026-09",
      Array.from({ length: 30 }, () => 0),
    ),
    daily(
      "2026-08",
      Array.from({ length: 31 }, () => 0),
      31,
    ),
  ],
  monthly: {
    hasAccounts: true,
    months: [
      { month: "2026-09", spentCents: 200_000 },
      { month: "2026-10", spentCents: 310_000 },
      { month: "2026-11", spentCents: 60_000 },
    ],
  },
  summary: {
    hasAccounts: true,
    spentCents: 60_000,
    categories: [
      { categoryId: "food", name: "Alimentação", spentCents: 40_000, count: 3, sharePct: "66.70" },
      { categoryId: null, name: "Sem categoria", spentCents: 20_000, count: 1, sharePct: "33.30" },
    ],
  },
  budgets: {
    items: [
      {
        budget: { id: "b1", categoryId: "food", limitCents: 50_000 },
        categoryName: "Alimentação",
        spentCents: 40_000,
        usedPct: "80.00",
        projectedCents: null,
        status: "attention",
        noticesSent: [80],
      },
      {
        budget: { id: "b0", categoryId: null, limitCents: 600_000 },
        categoryName: null,
        spentCents: 60_000,
        usedPct: "10.00",
        projectedCents: null,
        status: "ok",
        noticesSent: [],
      },
    ],
  },
  transactions: {
    data: [
      {
        id: "t1",
        accountId: "a1",
        occurredOn: "2026-11-05",
        occurredAt: "2026-11-05T11:40:00Z",
        amountCents: 950,
        direction: "debit",
        description: "CAFE",
        merchantName: "Café",
        categoryId: "bakery",
      },
    ],
    nextCursor: null,
  },
  pendingAnomalies: { data: [{ transaction: { id: "t1" } }] },
  accounts: { data: [{ id: "a1", type: "credit_card", institutionName: "Banco Dev" }] },
  categories: {
    data: [
      {
        id: "food",
        name: "Alimentação",
        subcategories: [{ id: "bakery", name: "Padaria e café" }],
      },
    ],
  },
} as unknown as SpendingSources;

const plain = (screen: SpendingScreenResponse) =>
  JSON.parse(JSON.stringify(screen).replaceAll("\u00a0", " ")) as SpendingScreenResponse;
const sentence = (parts: Array<{ text: string }>) => parts.map((part) => part.text).join("");

describe("toSpendingScreen", () => {
  const screen = plain(toSpendingScreen(sources, now));

  it("ritmo acumulado contra o mês anterior no mesmo dia", () => {
    expect(screen.pace.current.accumulatedCents).toEqual([10_000, 10_000, 30_000, 30_000, 60_000]);
    expect(screen.pace.previous?.label).toBe("Outubro");
    expect(sentence(screen.pace.footer)).toBe("R$ 100 acima de outubro no mesmo dia.");
  });

  it("previsão pelo ritmo do mês e média dos meses fechados", () => {
    expect(screen.monthly.projected?.cents).toBe(360_000);
    expect(screen.monthly.average?.cents).toBe(255_000);
    expect(screen.monthly.averageLabel).toBe("Média de set a out");
    expect(sentence(screen.monthly.footer)).toBe(
      "Novembro deve fechar perto de R$ 3.600, 41% acima da média dos últimos meses.",
    );
    expect(screen.forecast).toMatchObject({
      headline: { formatted: "R$ 3.600" },
      averageComparison: { label: "41% acima da média", isAbove: true },
      progressLabel: "Dia 5 de 30 · 17% da previsão já saiu",
    });
    expect(screen.forecast.rows).toContainEqual({
      label: "Outubro no mesmo dia",
      value: "R$ 500 (+R$ 100)",
    });
  });

  it("meses antes do primeiro movimento não entram na média dos fechados", () => {
    const months = [{ month: "2026-08", spentCents: 0, incomeCents: 0 }, ...sources.monthly.months];
    const { monthly } = plain(
      toSpendingScreen(
        { ...sources, monthly: { hasAccounts: true, months } } as SpendingSources,
        now,
      ),
    );
    expect(monthly.average?.cents).toBe(255_000);
    expect(monthly.averageLabel).toBe("Média de set a out");
  });

  it("média por dia da semana dos meses anteriores e os dias que concentram o gasto", () => {
    // Agosto e setembro sem nenhum movimento são de antes do histórico: só outubro conta.
    expect(screen.weekdays.days.map((day) => day.average.cents)).toEqual(
      Array<number>(7).fill(10_000),
    );
    expect(sentence(screen.weekdays.footer)).toMatch(/concentram \d+% do gasto médio da semana\.$/);
  });

  it("sem categoria vai para outros; tetos por categoria com o aviso de 80%", () => {
    expect(screen.categories.items.map((item) => item.categoryId)).toEqual(["food"]);
    expect(screen.categories.other).toEqual({
      sharePct: 33,
      spent: { cents: 20_000, formatted: "R$ 200,00" },
    });
    expect(screen.budgets).toHaveLength(1);
    expect(screen.budgets[0]).toMatchObject({ id: "b1", statusLabel: "80% · atenção" });
    expect(screen.budgets[0]!.marks.map((mark) => [mark.label, mark.isReached])).toEqual([
      ["400", true],
      ["teto 500", false],
    ]);
  });

  it("últimos lançamentos com conta, categoria e a marca de fora do padrão", () => {
    expect(screen.recentTransactions).toEqual([
      {
        id: "t1",
        description: "Café",
        detail: "Hoje, 08:40 · Banco Dev crédito · Padaria e café",
        shortDetail: "Hoje, 08:40 · Banco Dev crédito",
        direction: "debit",
        isUnusual: true,
        amount: { cents: -950, formatted: "−R$ 9,50" },
      },
    ]);
  });

  it("mês fechado: o total no lugar da previsão", () => {
    const closed = plain(toSpendingScreen(sources, new Date("2026-12-05T15:00:00-03:00")));
    expect(closed.isClosed).toBe(true);
    expect(closed.monthly.projected).toBeNull();
    expect(closed.forecast.headline.formatted).toBe("R$ 600");
    expect(sentence(closed.monthly.footer)).toMatch(/^Novembro fechou em R\$ 600, 76% abaixo/);
  });

  it("plano que só mostra o mês atual: sem comparação, e a tela continua", () => {
    const basic = plain(toSpendingScreen({ ...sources, previousDaily: [] }, now));
    expect(basic.pace.previous).toBeNull();
    expect(sentence(basic.pace.footer)).toBe("Sem meses anteriores para comparar.");
    expect(basic.forecast.rows).toContainEqual({ label: "Outubro no mesmo dia", value: "—" });
  });
});
