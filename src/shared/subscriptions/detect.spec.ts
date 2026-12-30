import { addMonthsToDayKey } from "../dates";
import {
  detectSubscription,
  knownServiceName,
  monthlyAmountCents,
  upcomingChargeOn,
} from "./detect";

const TODAY = "2026-10-26";
const monthly = (first: string, amounts: number[]) =>
  amounts.map((amountCents, index) => ({
    occurredOn: addMonthsToDayKey(first, index),
    amountCents,
  }));

describe("detectSubscription", () => {
  it("mensal estável: 3 cobranças bastam; próxima um mês depois da última", () => {
    expect(detectSubscription(monthly("2026-07-07", [2_190, 2_190, 2_190, 2_190]), TODAY)).toEqual({
      period: "monthly",
      charges: 4,
      firstChargeOn: "2026-07-07",
      lastChargeOn: "2026-10-07",
      lastAmountCents: 2_190,
      averageAmountCents: 2_190,
      nextChargeOn: "2026-11-07",
      stopped: false,
      priceIncrease: null,
    });
    expect(detectSubscription(monthly("2026-08-07", [2_190, 2_190]), TODAY)).toBeNull();
  });

  it("valores variando até 10% continuam a mesma assinatura", () => {
    const found = detectSubscription(monthly("2026-06-15", [10_000, 10_500, 9_800, 10_300]), TODAY);
    expect(found).toMatchObject({
      period: "monthly",
      priceIncrease: null,
      averageAmountCents: 10_150,
    });
  });

  it("um degrau de preço acima de 10% vira aumento; dois degraus não é assinatura", () => {
    expect(
      detectSubscription(monthly("2026-05-03", [3_990, 3_990, 3_990, 4_490, 4_490, 4_490]), TODAY),
    ).toMatchObject({
      lastAmountCents: 4_490,
      averageAmountCents: 4_490,
      priceIncrease: { previousAmountCents: 3_990, changedOn: "2026-08-03" },
    });
    expect(
      detectSubscription(monthly("2026-05-03", [3_000, 3_000, 5_000, 5_000, 8_000]), TODAY),
    ).toBeNull();
  });

  it("queda de preço não é marcada como aumento", () => {
    expect(
      detectSubscription(monthly("2026-05-01", [5_000, 5_000, 3_000, 3_000]), TODAY)?.priceIncrease,
    ).toBeNull();
  });

  it("anual: 2 cobranças com 350 a 380 dias", () => {
    const found = detectSubscription(
      [
        { occurredOn: "2025-09-20", amountCents: 16_680 },
        { occurredOn: "2026-09-21", amountCents: 16_680 },
      ],
      TODAY,
    );
    expect(found).toMatchObject({ period: "yearly", nextChargeOn: "2027-09-21", stopped: false });
  });

  it("falsos positivos: mercado semanal, gasto irregular e cobrança única", () => {
    const weekly = Array.from({ length: 12 }, (_, index) => ({
      occurredOn: new Date(Date.UTC(2026, 7, 1 + index * 7)).toISOString().slice(0, 10),
      amountCents: 30_000,
    }));
    expect(detectSubscription(weekly, TODAY)).toBeNull();
    expect(
      detectSubscription(
        [
          { occurredOn: "2026-07-02", amountCents: 20_000 },
          { occurredOn: "2026-07-17", amountCents: 25_000 },
          { occurredOn: "2026-08-02", amountCents: 21_000 },
          { occurredOn: "2026-08-17", amountCents: 27_000 },
        ],
        TODAY,
      ),
    ).toBeNull();
    expect(detectSubscription([{ occurredOn: "2026-10-01", amountCents: 100 }], TODAY)).toBeNull();
  });

  it("parada: sem cobrança em 2 períodos", () => {
    expect(detectSubscription(monthly("2026-03-10", [1_000, 1_000, 1_000]), TODAY)?.stopped).toBe(
      true,
    );
  });

  it("cobranças no mesmo dia viram uma só", () => {
    const found = detectSubscription(
      [
        ...monthly("2026-07-07", [2_190, 2_190, 2_190]),
        { occurredOn: "2026-09-07", amountCents: 100 },
      ],
      TODAY,
    );
    expect(found?.charges).toBe(3);
  });
});

describe("monthlyAmountCents e knownServiceName", () => {
  it("anual dividida por 12; nome de serviço conhecido por palavra inteira", () => {
    expect(monthlyAmountCents("yearly", 16_680)).toBe(1_390);
    expect(monthlyAmountCents("monthly", 4_490)).toBe(4_490);
    expect(knownServiceName("netflix com")).toBe("Netflix");
    expect(knownServiceName("smart fit")).toBe("Smart Fit");
    expect(knownServiceName("vivotek")).toBeNull();
  });
});

describe("upcomingChargeOn", () => {
  it("data que já passou avança até hoje ou depois, no mesmo dia do mês", () => {
    expect(upcomingChargeOn("2026-08-10", "monthly", TODAY)).toBe("2026-11-10");
    expect(upcomingChargeOn("2026-08-31", "monthly", "2026-09-15")).toBe("2026-09-30");
    expect(upcomingChargeOn("2025-03-01", "yearly", TODAY)).toBe("2027-03-01");
  });

  it("anual: só avança o ano quando o dia deste ano já passou", () => {
    expect(upcomingChargeOn("2020-10-25", "yearly", TODAY)).toBe("2027-10-25");
    expect(upcomingChargeOn("2020-10-26", "yearly", TODAY)).toBe(TODAY);
    expect(upcomingChargeOn("2020-12-05", "yearly", TODAY)).toBe("2026-12-05");
  });

  it("data de séculos atrás não custa um passo por mês", () => {
    const startedAt = performance.now();
    for (let i = 0; i < 1_000; i += 1) upcomingChargeOn("0100-01-05", "monthly", TODAY);
    expect(performance.now() - startedAt).toBeLessThan(500);
    expect(upcomingChargeOn("0100-01-05", "monthly", TODAY)).toBe("2026-11-05");
  });

  it("hoje ou depois fica como está", () => {
    expect(upcomingChargeOn(TODAY, "monthly", TODAY)).toBe(TODAY);
    expect(upcomingChargeOn("2027-01-05", "monthly", TODAY)).toBe("2027-01-05");
  });
});
