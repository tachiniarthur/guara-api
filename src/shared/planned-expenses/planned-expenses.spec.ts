import { detectRecurringExpense } from "./detect";
import { addMonthsToMonthKey, monthsBetween } from "./months";
import { projectFixedExpenses } from "./projection";

describe("meses", () => {
  it("soma e subtrai atravessando o ano", () => {
    expect(addMonthsToMonthKey("2026-11", 2)).toBe("2027-01");
    expect(addMonthsToMonthKey("2026-01", -1)).toBe("2025-12");
    expect(addMonthsToMonthKey("2026-11", 61)).toBe("2031-12");
    expect(monthsBetween("2026-11", "2027-02")).toBe(3);
    expect(monthsBetween("2027-02", "2026-11")).toBe(-3);
  });
});

describe("detectRecurringExpense", () => {
  const charge = (occurredOn: string, amountCents: number) => ({ occurredOn, amountCents });

  it("3 meses seguidos com valor parecido até o mês atual: recorrente", () => {
    expect(
      detectRecurringExpense(
        [
          charge("2026-09-10", 120_000),
          charge("2026-10-10", 120_000),
          charge("2026-11-10", 121_000),
        ],
        "2026-11",
      ),
    ).toEqual({
      months: ["2026-09", "2026-10", "2026-11"],
      amountCents: 121_000,
      lastChargeOn: "2026-11-10",
    });
  });

  it("a cobrança deste mês ainda não caiu: a sequência pode terminar no mês anterior", () => {
    expect(
      detectRecurringExpense(
        [charge("2026-08-28", 50_000), charge("2026-09-28", 50_000), charge("2026-10-28", 50_000)],
        "2026-11",
      ),
    ).toMatchObject({ months: ["2026-08", "2026-09", "2026-10"], amountCents: 50_000 });
  });

  it("soma o mês: duas compras no mesmo mês contam juntas", () => {
    expect(
      detectRecurringExpense(
        [
          charge("2026-09-05", 30_000),
          charge("2026-09-20", 30_000),
          charge("2026-10-05", 60_000),
          charge("2026-11-05", 60_000),
        ],
        "2026-11",
      ),
    ).toMatchObject({ amountCents: 60_000 });
  });

  it("menos de 3 meses, buraco na sequência, parado há 2 meses ou valor variando: não é", () => {
    expect(
      detectRecurringExpense([charge("2026-10-01", 1_000), charge("2026-11-01", 1_000)], "2026-11"),
    ).toBeNull();
    expect(
      detectRecurringExpense(
        [charge("2026-08-01", 1_000), charge("2026-10-01", 1_000), charge("2026-11-01", 1_000)],
        "2026-11",
      ),
    ).toBeNull();
    expect(
      detectRecurringExpense(
        [charge("2026-07-01", 1_000), charge("2026-08-01", 1_000), charge("2026-09-01", 1_000)],
        "2026-11",
      ),
    ).toBeNull();
    expect(
      detectRecurringExpense(
        [charge("2026-09-01", 1_000), charge("2026-10-01", 3_000), charge("2026-11-01", 1_000)],
        "2026-11",
      ),
    ).toBeNull();
  });

  it("sequência longa: só os 3 meses mais recentes precisam ser parecidos", () => {
    expect(
      detectRecurringExpense(
        [
          charge("2026-06-01", 800),
          charge("2026-07-01", 1_000),
          charge("2026-08-01", 1_000),
          charge("2026-09-01", 1_000),
        ],
        "2026-10",
      ),
    ).toMatchObject({ months: ["2026-06", "2026-07", "2026-08", "2026-09"] });
  });
});

describe("projectFixedExpenses", () => {
  const base = { currentMonth: "2026-11", count: 3 };

  it("começa no mês seguinte: o mês atual nunca é projetado", () => {
    const months = projectFixedExpenses({
      ...base,
      subscriptions: [],
      planned: [
        {
          id: "carro",
          name: "Parcela do carro",
          categoryId: null,
          amountCents: 150_000,
          startMonth: "2026-11",
          endMonth: "2031-06",
        },
      ],
    });
    expect(months.map((m) => [m.month, m.totalCents])).toEqual([
      ["2026-12", 150_000],
      ["2027-01", 150_000],
      ["2027-02", 150_000],
    ]);
  });

  it("gasto futuro só entre o início e o fim", () => {
    const months = projectFixedExpenses({
      ...base,
      subscriptions: [],
      planned: [
        {
          id: "curso",
          name: "Curso",
          categoryId: "education",
          amountCents: 40_000,
          startMonth: "2027-01",
          endMonth: "2027-01",
        },
      ],
    });
    expect(months.map((m) => m.plannedCents)).toEqual([0, 40_000, 0]);
  });

  it("mensal todo mês desde a próxima cobrança; anual só no mês dela", () => {
    const months = projectFixedExpenses({
      ...base,
      count: 14,
      subscriptions: [
        {
          id: "netflix",
          name: "Netflix",
          categoryId: null,
          period: "monthly",
          amountCents: 4_490,
          nextChargeOn: "2026-11-27",
        },
        {
          id: "nova",
          name: "Academia",
          categoryId: null,
          period: "monthly",
          amountCents: 9_990,
          nextChargeOn: "2027-02-05",
        },
        {
          id: "anuidade",
          name: "Anuidade",
          categoryId: null,
          period: "yearly",
          amountCents: 36_000,
          nextChargeOn: "2027-01-15",
        },
        {
          id: "sem-data",
          name: "Anual sem data",
          categoryId: null,
          period: "yearly",
          amountCents: 1_000,
          nextChargeOn: null,
        },
      ],
      planned: [],
    });
    const byMonth = Object.fromEntries(months.map((m) => [m.month, m.subscriptionsCents]));
    expect(byMonth["2026-12"]).toBe(4_490);
    expect(byMonth["2027-01"]).toBe(4_490 + 36_000);
    expect(byMonth["2027-02"]).toBe(4_490 + 9_990);
    expect(byMonth["2028-01"]).toBe(4_490 + 9_990 + 36_000);
    expect(months[1]!.items.map((item) => item.id)).toEqual(["anuidade", "netflix"]);
  });
});
