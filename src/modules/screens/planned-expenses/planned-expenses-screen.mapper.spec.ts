import type { PlannedExpense } from "@/shared/schemas";
import {
  toPlannedExpensesScreen,
  toProjectionScreen,
  toSuggestionsScreen,
} from "./planned-expenses-screen.mapper";

const expense = (changes: Partial<PlannedExpense>): PlannedExpense => ({
  id: "00000000-0000-4000-8000-000000000001",
  name: "Parcela do carro",
  amountCents: 150_000,
  categoryId: null,
  startMonth: "2026-12",
  endMonth: "2031-06",
  source: "manual",
  createdAt: "2026-11-01T12:00:00.000Z",
  updatedAt: "2026-11-01T12:00:00.000Z",
  ...changes,
});

/** O Intl separa "R$" do número com espaço que não quebra; nos textos esperados vai o comum. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;

describe("toPlannedExpensesScreen", () => {
  it("mostra o período e soma só os que ainda valem", () => {
    const screen = plain(
      toPlannedExpensesScreen(
        [
          expense({}),
          expense({ name: "Aluguel", amountCents: 200_000, endMonth: null, source: "detected" }),
          expense({
            name: "Curso",
            amountCents: 50_000,
            startMonth: "2026-08",
            endMonth: "2026-11",
          }),
        ],
        "2026-11",
      ),
    );
    expect(screen.summary).toBe("2 gastos · R$ 3.500,00 por mês enquanto todos valem");
    expect(screen.items.map((item) => item.periodLabel)).toEqual([
      "dez 2026 → jun 2031",
      "a partir de dez 2026, sem data de fim",
      "ago 2026 → nov 2026",
    ]);
    expect(screen.items.map((item) => item.isDetected)).toEqual([false, true, false]);
  });

  it("sem nenhum valendo, não tem resumo", () => {
    expect(toPlannedExpensesScreen([], "2026-11").summary).toBeNull();
    expect(
      toPlannedExpensesScreen([expense({ endMonth: "2026-11" })], "2026-11").summary,
    ).toBeNull();
  });
});

it("toSuggestionsScreen cita os três meses mais recentes", () => {
  const { items } = plain(
    toSuggestionsScreen([
      {
        key: "aluguel",
        name: "Aluguel",
        amountCents: 180_000,
        categoryId: null,
        months: ["2026-08", "2026-09", "2026-10", "2026-11"],
        lastChargeOn: "2026-11-05",
      },
    ]),
  );
  expect(items).toEqual([
    {
      key: "aluguel",
      name: "Aluguel",
      amount: { cents: 180_000, formatted: "R$ 1.800,00" },
      streakLabel: "4 meses seguidos",
      monthsLabel: "setembro, outubro e novembro",
    },
  ]);
});

it("toProjectionScreen formata cada mês e diz de onde vem cada gasto", () => {
  const screen = plain(
    toProjectionScreen(
      {
        currentMonth: "2026-11",
        months: [
          {
            month: "2026-12",
            totalCents: 154_490,
            subscriptionsCents: 4_490,
            plannedCents: 150_000,
            items: [
              { kind: "planned", id: "a", name: "Carro", categoryId: null, amountCents: 150_000 },
              { kind: "subscription", id: "b", name: "Tv", categoryId: null, amountCents: 4_490 },
            ],
          },
        ],
      },
      1,
    ),
  );
  expect(screen.plannedCount).toBe(1);
  expect(screen.months[0]).toMatchObject({
    month: "2026-12",
    labels: { name: "dezembro", short: "Dez 2026", long: "Dezembro 2026" },
    total: { cents: 154_490, formatted: "R$ 1.544,90" },
    items: [{ kindLabel: "Gasto futuro" }, { kindLabel: "Assinatura" }],
  });
});
