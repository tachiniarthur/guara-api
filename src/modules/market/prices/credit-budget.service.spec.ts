import { AppConfig, type Env } from "@/config";
import { CreditBudgetService, budgetLimits, periodStart } from "./credit-budget.service";
import { memoryPrices } from "./testing";

const NOW = new Date("2026-11-09T15:30:42Z");

function setup(quota = { perMinute: 8, perDay: 800 }, ratio = 0.8) {
  const prices = memoryPrices();
  const config = new AppConfig({
    TWELVE_DATA_CREDITS_PER_MINUTE: quota.perMinute,
    TWELVE_DATA_CREDITS_PER_DAY: quota.perDay,
    TWELVE_DATA_BUDGET_RATIO: ratio,
  } as unknown as Env);
  return {
    ...prices,
    budget: new CreditBudgetService(prices.serviceDb, prices.repository, config),
  };
}

describe("CreditBudgetService", () => {
  it("usa 80% da cota: 6 por minuto e 640 por dia no plano gratuito", () => {
    expect(budgetLimits({ perMinute: 8, perDay: 800 }, 0.8)).toEqual({ perMinute: 6, perDay: 640 });
    expect(budgetLimits({ perMinute: 1, perDay: 1 }, 0.5)).toEqual({ perMinute: 1, perDay: 1 });
  });

  it("janelas em UTC: o minuto cheio e a meia-noite", () => {
    expect(periodStart("minute", NOW)).toEqual(new Date("2026-11-09T15:30:00Z"));
    expect(periodStart("day", NOW)).toEqual(new Date("2026-11-09T00:00:00Z"));
  });

  it("recusa a partir do 7º crédito no mesmo minuto e libera no minuto seguinte", async () => {
    const { budget } = setup();
    for (let i = 0; i < 6; i += 1) expect(await budget.reserve("twelve_data", 1, NOW)).toBe(true);
    expect(await budget.reserve("twelve_data", 1, NOW)).toBe(false);
    expect(await budget.reserve("twelve_data", 1, new Date("2026-11-09T15:31:00Z"))).toBe(true);
  });

  it("estouro do dia não gasta o minuto (reserva dos dois juntos)", async () => {
    const { budget, state } = setup({ perMinute: 100, perDay: 5 }, 1);
    for (let i = 0; i < 5; i += 1) expect(await budget.reserve("twelve_data", 1, NOW)).toBe(true);
    expect(await budget.reserve("twelve_data", 1, NOW)).toBe(false);
    const minuteKey = `twelve_data|minute|${periodStart("minute", NOW).toISOString()}`;
    expect(state.credits.get(minuteKey)).toBe(5);
    expect(await budget.remainingToday("twelve_data", NOW)).toBe(0);
    // Dia seguinte (UTC) começa zerado.
    expect(await budget.reserve("twelve_data", 1, new Date("2026-11-10T00:00:05Z"))).toBe(true);
  });

  it("pedido maior que o teto nunca passa", async () => {
    const { budget } = setup();
    expect(await budget.reserve("twelve_data", 7, NOW)).toBe(false);
  });

  it("depois de um 429 o minuto fica cheio", async () => {
    const { budget } = setup();
    expect(await budget.reserve("twelve_data", 1, NOW)).toBe(true);
    await budget.exhaustMinute("twelve_data", NOW);
    expect(await budget.reserve("twelve_data", 1, NOW)).toBe(false);
  });
});
