import type { SpendingSummaryResponse } from "@/shared/schemas";
import { type BudgetDetailSources, toBudgetDetailScreen } from "./budget-detail.mapper";
import { isCategoryBudget } from "./budget-progress";
import { type BudgetsScreenSources, toBudgetsScreen } from "./budgets-screen.mapper";

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;

const month = (key: string, spentCents: number) =>
  ({
    month: key,
    incomeCents: 500_000,
    spentCents,
    categories: [{ categoryId: "food", spentCents, count: 2 }],
  }) as unknown as SpendingSummaryResponse;

const budgets = {
  month: "2026-11",
  items: [
    {
      budget: { id: "b1", categoryId: "food", limitCents: 100_000 },
      categoryName: "Alimentação",
      spentCents: 74_200,
      usedPct: "74.20",
      projectedCents: 96_000,
      status: "ok",
      noticesSent: [],
    },
    {
      budget: { id: "b0", categoryId: null, limitCents: 600_000 },
      categoryName: null,
      spentCents: 300_000,
      usedPct: "50.00",
      projectedCents: null,
      status: "ok",
      noticesSent: [],
    },
  ],
} as unknown as BudgetsScreenSources["budgets"];

describe("toBudgetsScreen", () => {
  const screen = plain(
    toBudgetsScreen({
      budgets,
      previousMonths: [month("2026-10", 120_000), month("2026-09", 80_000)],
    }),
  );

  it("só os tetos por categoria, com a situação e o ritmo", () => {
    expect(screen.items).toHaveLength(1);
    expect(screen.items[0]).toMatchObject({
      id: "b1",
      categoryId: "food",
      situation: "near_limit",
      summary: "74% · Faltam R$ 258,00 · no ritmo atual, fecha perto de R$ 960",
    });
    expect(screen.summary).toMatchObject({
      activeCountLabel: "1 teto ativo",
      limit: { formatted: "R$ 1.000,00" },
      note: "74% do total dos tetos · recomeçam no dia 1º de dezembro",
    });
    expect(screen.tightest?.text).toBe("Alimentação já está em 74% do teto.");
  });

  it("meses anteriores contam o teto estourado", () => {
    expect(screen.previousMonths).toEqual([
      {
        month: "2026-10",
        name: "Outubro",
        note: "Alimentação: R$ 1.200 de R$ 1.000",
        hasExceeded: true,
      },
      { month: "2026-09", name: "Setembro", note: "Nenhum teto estourado", hasExceeded: false },
    ]);
  });
});

describe("toBudgetDetailScreen", () => {
  const item = budgets.items.find(isCategoryBudget)!;
  const sources = {
    item,
    month: "2026-11",
    months: [
      month("2026-08", 0),
      month("2026-09", 80_000),
      month("2026-10", 120_000),
      month("2026-11", 74_200),
    ],
    category: {
      month: "2026-11",
      transactions: {
        data: [
          {
            id: "t1",
            accountId: "a1",
            occurredOn: "2026-11-04",
            occurredAt: null,
            amountCents: 5_000,
            direction: "debit",
            description: "MERCADO",
            merchantName: null,
          },
        ],
      },
    },
    accounts: { data: [{ id: "a1", type: "savings", institutionName: "Banco Dev" }] },
  } as unknown as BudgetDetailSources;

  it("histórico do mais antigo ao atual, com os meses que passaram do limite", () => {
    const { history } = plain(toBudgetDetailScreen(sources));
    expect(history.months.map((row) => [row.label, row.spentLabel, row.isOverLimit])).toEqual([
      ["ago", "0", false],
      ["set", "800", false],
      ["out", "1.200", true],
      ["nov*", "742", false],
    ]);
    expect(history.subtitle).toBe("Teto de R$ 1.000 · outubro passou do limite");
    expect(history.footnote).toBe("*novembro até hoje. Média dos 3 meses anteriores: R$ 667.");
  });

  it("avisos e os lançamentos que contaram", () => {
    const screen = plain(toBudgetDetailScreen(sources));
    expect(screen.notices).toEqual([
      { title: "R$ 800 · 1º de 2 avisos", detail: "Ainda não chegou", isSent: false },
      { title: "R$ 1.000 · teto", detail: "Ainda não chegou", isSent: false },
    ]);
    expect(screen.countedTransactions).toEqual({
      countLabel: "2 em novembro",
      items: [
        {
          id: "t1",
          description: "MERCADO",
          detail: "4 de novembro · Banco Dev poupança",
          amount: { cents: -5_000, formatted: "−R$ 50,00" },
        },
      ],
    });
  });

  it("plano que só mostra o mês atual: histórico de um mês, sem média", () => {
    const { history } = plain(toBudgetDetailScreen({ ...sources, months: [month("2026-11", 1)] }));
    expect(history.footnote).toBe("*novembro até hoje.");
  });
});
