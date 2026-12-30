import type { ReportPeriodId, Transaction } from "@/shared/schemas";
import { getReportPeriod } from "./report-period";
import { type ReportSources, toReportScreen } from "./report-screen.mapper";
import { toReportTimeline, toReportTimelineDays } from "./report-timeline.mapper";
import { toReportUnits } from "./report-units";

const now = new Date("2026-11-17T12:00:00-03:00");
const ACCOUNT_ID = "6e0f3a52-3f4e-4d1b-9a57-0b6a2f6c1a01";

/** O Intl separa "R$" do número com espaço que não quebra; os testes comparam com espaço. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;
const sentence = (parts: Array<{ text: string }>) => parts.map((part) => part.text).join("");

function daily(month: string, daysInMonth: number, throughDay: number, spentCents: number) {
  return {
    hasAccounts: true,
    month,
    daysInMonth,
    throughDay,
    days: Array.from({ length: throughDay }, (_, index) => ({
      day: index + 1,
      incomeCents: index + 1 === 5 ? 800_000 : 0,
      spentCents,
    })),
  };
}

function transaction(
  occurredOn: string,
  amountCents: number,
  changes: Partial<Transaction> = {},
): Transaction {
  return {
    id: `6e0f3a52-3f4e-4d1b-9a57-${String(amountCents).padStart(12, "0")}`,
    accountId: ACCOUNT_ID,
    occurredOn,
    occurredAt: `${occurredOn}T13:14:00.000Z`,
    amountCents,
    direction: "debit",
    kind: "purchase",
    description: "Lançamento",
    merchantName: null,
    categoryId: null,
    categorySource: null,
    note: null,
    ...changes,
  };
}

const salary = transaction("2026-11-05", 800_000, { direction: "credit", merchantName: "Salário" });
const groceries = transaction("2026-11-10", 10_000, { categoryId: "food" });
const labels = {
  accountById: new Map([[ACCOUNT_ID, { type: "checking", institutionName: "Banco Aurora" }]]),
  unusualIds: new Set([groceries.id]),
  categories: { nameOf: new Map([["food", "Alimentação"]]) },
} as unknown as Parameters<typeof toReportTimelineDays>[2];

// Novembro até o dia 17: R$ 8.000 no dia 5 e R$ 100 de gasto por dia.
const currentMonth = daily("2026-11", 30, 17, 10_000);
const previousMonth = daily("2026-10", 31, 31, 8_000);
const monthly = {
  hasAccounts: true,
  months: [
    { month: "2026-09", incomeCents: 700_000, spentCents: 600_000, balanceCents: 100_000 },
    { month: "2026-10", incomeCents: 700_000, spentCents: 248_000, balanceCents: 452_000 },
    { month: "2026-11", incomeCents: 800_000, spentCents: 170_000, balanceCents: 630_000 },
  ],
};

function build(
  periodId: ReportPeriodId,
  changes: Partial<ReportSources> = {},
  accountsNetByDay: Map<string, number> | null = null,
) {
  const period = getReportPeriod(periodId, now);
  const units = toReportUnits(period, {
    daily: [previousMonth, currentMonth],
    monthly,
    accountsNetByDay,
  });
  return plain(
    toReportScreen({
      period,
      units,
      currentMonth,
      previousMonth,
      accountsTotalCents: 1_000_000,
      largestByDay: [salary, groceries],
      movements: { count: 2, largest: [salary, groceries] },
      categoryTotals: [
        { name: "Alimentação", spentCents: 100_000 },
        { name: "Transporte", spentCents: 70_000 },
      ],
      summary: {
        categories: [
          { name: "Alimentação", spentCents: 100_000, averageCents: 80_000 },
          { name: "Transporte", spentCents: 70_000, averageCents: 70_000 },
          { name: "Eletrônicos", spentCents: 5_000, averageCents: 0 },
        ],
      } as ReportSources["summary"],
      labels,
      canExport: true,
      ...changes,
    }),
  );
}

describe("toReportScreen", () => {
  it("este mês: totais, saldo voltando do de hoje e previsão até o fim do mês", () => {
    const report = build("month");
    expect(report.period.rangeLabel).toBe("1 a 17 de novembro");
    expect(report.totals.income.formatted).toBe("R$ 8.000,00");
    expect(report.totals.spent.formatted).toBe("R$ 1.700,00");
    expect(report.totals.leftover).toEqual({
      label: "Sobrou",
      value: "R$ 6.300,00",
      isNegative: false,
      note: "79% do que entrou",
    });
    const { balance } = report;
    // Começou = hoje − o que sobrou no mês.
    expect(balance.stats.start).toEqual({ label: "Começou o mês", value: "R$ 3.700,00" });
    expect(balance.points).toHaveLength(17);
    expect(balance.points.at(-1)).toMatchObject({
      title: "Hoje, dia 17",
      balance: { cents: 1_000_000 },
    });
    // 13 dias à frente, a R$ 100 por dia.
    expect(balance.projection).toHaveLength(13);
    expect(balance.projection.at(-1)?.balance.cents).toBe(870_000);
    expect(balance.stats.outlook).toEqual({ label: "Previsão dia 30", value: "≈ R$ 8.700" });
    expect(sentence(balance.conclusion)).toBe(
      "O saldo deve fechar R$ 5.000 acima do começo do mês.",
    );
    expect(balance.events[0]).toMatchObject({ kind: "expense", pointIndex: 0 });
    expect(balance.events[1]).toEqual({ kind: "income", pointIndex: 4, label: "Salário" });
    expect(balance.axis.map((tick) => tick.label)).toEqual([
      "1",
      "5",
      "10",
      "15",
      "20",
      "25",
      "30",
      "hoje",
    ]);
  });

  it("o saldo volta pelo que mudou nas contas: compra no cartão não muda, pagar a fatura sim", () => {
    const accountsNet = new Map([
      ["2026-11-05", 800_000],
      ["2026-11-12", -150_000],
    ]);
    const { balance, totals } = build("month", {}, accountsNet);
    expect(totals.leftover.value).toBe("R$ 6.300,00");
    expect(balance.stats.start.value).toBe("R$ 3.500,00");
    expect(balance.points.map((point) => point.balance.cents)).toEqual([
      ...Array<number>(4).fill(350_000),
      ...Array<number>(7).fill(1_150_000),
      ...Array<number>(6).fill(1_000_000),
    ]);
    const months = build("3m", {}, new Map([...accountsNet, ["2026-10-31", 50_000]]));
    expect(months.balance.points.map((point) => point.balance.cents)).toEqual([
      300_000, 350_000, 1_000_000,
    ]);
  });

  it("entradas e saídas por semana, com a atual em andamento", () => {
    const { flow } = build("month");
    expect(flow.groups.map((group) => [group.label, group.shortLabel, group.isPartial])).toEqual([
      ["1 a 7 nov", "1–7", false],
      ["8 a 14 nov", "8–14", false],
      ["15 a 17 nov", "15–17", true],
    ]);
    expect(flow.partialNote).toBe("semana em andamento");
    expect(sentence(flow.conclusion)).toBe(
      "A semana mais cara foi 1 a 7 nov, com R$ 700 de saídas.",
    );
  });

  it("movimentos do mais recente, com o fora do padrão marcado", () => {
    const { movements } = build("month");
    expect(movements.linkLabel).toBe("Ver 2 lançamentos");
    expect(movements.items).toMatchObject([
      {
        dateLabel: "10 nov",
        detail: "Banco Aurora · 10:14",
        amount: { formatted: "−R$ 100,00" },
        isUnusual: true,
      },
      { dateLabel: "5 nov", amount: { formatted: "+R$ 8.000,00" }, isUnusual: false },
    ]);
  });

  it("compara com o mês passado até o mesmo dia e com a média de cada categoria", () => {
    const { comparison } = build("month");
    expect(comparison.title).toBe("Comparado com outubro");
    expect(comparison.categories).toEqual([
      {
        name: "Alimentação",
        detail: "R$ 1.000 contra média de R$ 800",
        changeLabel: "+25%",
        trend: "up",
      },
      {
        name: "Eletrônicos",
        detail: "Sem gasto nos 3 meses anteriores",
        changeLabel: "novo",
        trend: "new",
      },
      {
        name: "Transporte",
        detail: "R$ 700 contra média de R$ 700",
        changeLabel: "igual",
        trend: "same",
      },
    ]);
    expect(comparison.sameDay).toMatchObject({
      caption: "Até o dia 17, em cada mês",
      income: { trend: "same" },
      spent: { changeLabel: "+25%", previous: { formatted: "R$ 1.360" } },
    });
  });

  it("sem 3 meses de histórico, não diz que não houve gasto", () => {
    const { comparison } = build("month", {
      summary: {
        categories: [{ name: "Alimentação", spentCents: 100_000, averageCents: null }],
      } as ReportSources["summary"],
    });
    const noHistory = "Ainda sem 3 meses de histórico para comparar";
    expect(comparison.categories[0]?.detail).toBe(noHistory);
    expect(sentence(comparison.conclusion)).toBe(noHistory);
  });

  it("sem o mês passado no plano, fica só a comparação com a média", () => {
    const { comparison } = build("month", { previousMonth: null });
    expect(comparison).toMatchObject({ title: "Comparado com a sua média", sameDay: null });
  });

  it("3 meses: um ponto por mês, sem previsão", () => {
    const report = build("3m");
    expect(report.period.rangeLabel).toBe("setembro a novembro de 2026");
    expect(report.balance.points.map((point) => point.title)).toEqual([
      "Setembro 2026",
      "Outubro 2026",
      "Novembro 2026 (até hoje)",
    ]);
    expect(report.balance.projection).toEqual([]);
    expect(report.balance.stats.outlook.label).toBe("Sobra por mês");
    expect(report.flow.title).toBe("Entradas e saídas por mês");
  });

  it("7 dias, sem o saldo das contas: a linha é a sobra acumulada", () => {
    const report = build("7d", { accountsTotalCents: null });
    expect(report.period.rangeLabel).toBe("11 a 17 de novembro");
    expect(report.flow.groups).toHaveLength(7);
    expect(report.balance.title).toBe("Sobra acumulada");
    expect(report.balance.stats.start.value).toBe("R$ 0,00");
    expect(report.balance.stats.today.value).toBe("-R$ 700,00");
  });

  it("acima de 5 categorias, as menores viram Outros", () => {
    const categoryTotals = [50, 20, 10, 10, 6, 4].map((spentCents, index) => ({
      name: `Categoria ${index}`,
      spentCents,
    }));
    const { breakdown } = build("month", { categoryTotals });
    expect(breakdown).toHaveLength(5);
    expect(breakdown.at(-1)).toMatchObject({
      label: "Outros",
      share: { formatted: "10%" },
      isOther: true,
    });
  });

  it("sem lançamentos: vazio", () => {
    const report = build("month", { units: [], categoryTotals: [] });
    expect(report).toMatchObject({ hasMovements: false, breakdown: [] });
  });
});

describe("linha do tempo", () => {
  const period = getReportPeriod("month", now);
  const units = toReportUnits(period, {
    daily: [currentMonth],
    monthly: null,
    accountsNetByDay: null,
  });
  const history = { period, units, accountsTotalCents: 1_000_000 };

  it("resumo com os sinais", () => {
    expect(plain(toReportTimeline({ ...history, canExport: true }))).toMatchObject({
      start: { value: "R$ 3.700,00" },
      income: { formatted: "+R$ 8.000,00" },
      spent: { formatted: "−R$ 1.700,00" },
      today: { formatted: "R$ 10.000,00" },
      hasDailyBalance: true,
    });
  });

  it("dias com o saldo no fim de cada um", () => {
    const days = plain(toReportTimelineDays([groceries, salary], history, labels));
    expect(days).toMatchObject([
      {
        title: "10 nov · ter",
        closingBalance: { formatted: "R$ 10.700,00" },
        items: [{ detail: "Banco Aurora · 10:14 · Alimentação" }],
      },
      { title: "5 nov · qui", items: [{ detail: "Banco Aurora · 10:14 · Entrada" }] },
    ]);
  });

  it("nos períodos por mês, sem saldo do dia", () => {
    const months = getReportPeriod("3m", now);
    const [day] = toReportTimelineDays([groceries], { ...history, period: months }, labels);
    expect(day?.closingBalance).toBeNull();
  });
});
