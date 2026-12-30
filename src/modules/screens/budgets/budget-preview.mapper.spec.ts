import type { SpendingSummaryResponse } from "@/shared/schemas";
import { toBudgetPreviewScreen } from "./budget-preview.mapper";

const now = new Date("2026-11-23T15:00:00-03:00");
const category = { id: "food", name: "Alimentação" };
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;

const month = (key: string, spentCents: number) =>
  ({
    month: key,
    incomeCents: 500_000,
    spentCents,
    categories: [{ categoryId: "food", spentCents, count: 2 }],
  }) as unknown as SpendingSummaryResponse;

const months = [
  month("2026-08", 60_000),
  month("2026-09", 120_000),
  month("2026-10", 90_000),
  month("2026-11", 74_200),
];

describe("toBudgetPreviewScreen", () => {
  it("compara os gastos da categoria com o teto digitado", () => {
    const screen = plain(toBudgetPreviewScreen({ category, limitCents: 100_000, months }, now));
    expect(screen.averageHint).toBe("Sua média nos últimos 3 meses: R$ 900");
    expect(screen.progress).toMatchObject({
      spent: { formatted: "R$ 742" },
      usedPct: 74.2,
      usedPctLabel: "74%",
      status: "ok",
      note: "Você recebe 2 avisos: em R$ 800 e ao bater o teto de R$ 1.000. Cada um chega uma única vez por mês.",
    });
    expect(screen.history).toMatchObject({
      title: "Alimentação nos últimos 4 meses",
      note: "Com o teto de R$ 1.000, só setembro teria passado do limite.",
      footnote: "*novembro até o dia 23",
      averageCents: 90_000,
      average: { label: "Média dos últimos 3 meses", value: "R$ 900" },
      largest: { value: "R$ 1.200 em setembro" },
      overLimit: { value: "1 de 4" },
    });
    expect(screen.history.months.at(-1)).toMatchObject({ label: "nov*", isCurrent: true });
  });

  it("os meses antes do primeiro movimento não entram na média", () => {
    const beforeHistory = { ...month("2026-09", 0), incomeCents: 0 };
    const screen = plain(
      toBudgetPreviewScreen(
        { category, limitCents: null, months: [beforeHistory, ...months.slice(2)] },
        now,
      ),
    );
    expect(screen.averageHint).toBe("Sua média no último mês: R$ 900");
  });

  it("sem valor digitado, só o histórico", () => {
    const { progress, history } = plain(
      toBudgetPreviewScreen({ category, limitCents: null, months }, now),
    );
    expect(progress).toBeNull();
    expect(history.note).toBeNull();
    expect(history.overLimit.value).toBe("—");
    expect(history.months.some((row) => row.isOverLimit)).toBe(false);
  });

  it("no primeiro mês não há média nem maior mês inventado", () => {
    const screen = plain(
      toBudgetPreviewScreen({ category, limitCents: 50_000, months: [month("2026-11", 0)] }, now),
    );
    expect(screen.averageHint).toBeNull();
    expect(screen.history).toMatchObject({
      title: "Alimentação neste mês",
      note: "Com o teto de R$ 500, nenhum mês teria passado do limite.",
      average: { value: "—" },
      largest: { value: "—" },
    });
  });
});
