import { NOTIFICATION_TEMPLATES, NOTIFICATION_TYPES, renderNotification } from "./templates";

describe("templates de notificação", () => {
  it("alerta de compra e de venda", () => {
    const buy = renderNotification("price_alert_triggered", {
      alertId: "a",
      symbol: "PETR4",
      direction: "buy",
      targetPriceCents: 2900,
      priceCents: 2850,
    });
    expect(buy.title).toBe("PETR4 chegou ao seu preço de compra");
    expect(buy.body).toBe("PETR4 está cotado a R$ 28,50. Seu alerta de compra era em R$ 29,00.");
    expect(buy.email!.subject).toBe(buy.title);
    expect(buy.email!.text).toContain("desligue os avisos por e-mail");

    const sell = renderNotification("price_alert_triggered", {
      alertId: "a",
      symbol: "VALE3",
      direction: "sell",
      targetPriceCents: 7000,
      priceCents: 7012,
    });
    expect(sell.title).toBe("VALE3 chegou ao seu preço de venda");

    const usd = renderNotification("price_alert_triggered", {
      alertId: "a",
      symbol: "AAPL",
      direction: "buy",
      targetPriceCents: 30000,
      priceCents: 29950,
      currency: "USD",
      micCode: "XNAS",
    });
    expect(usd.body).toBe("AAPL está cotado a US$ 299,50. Seu alerta de compra era em US$ 300,00.");
  });

  it("avisos de teto: faixa e estouro, por categoria e do mês", () => {
    const data = {
      budgetId: "b",
      categoryId: "food",
      categoryName: "Alimentação",
      month: "2026-10",
      band: 80,
      spentCents: 82_000,
      limitCents: 100_000,
    };
    const warning = renderNotification("budget_threshold_reached", data);
    expect(warning.title).toBe("Você já usou 80% do teto de Alimentação");
    expect(warning.body).toBe("Gastou R$ 820,00 de R$ 1.000,00 neste mês. Faltam R$ 180,00.");
    expect(warning.email!.text).toContain("tetos de gasto");

    const exceeded = renderNotification("budget_exceeded", {
      ...data,
      categoryId: null,
      categoryName: null,
      band: 100,
      spentCents: 112_500,
    });
    expect(exceeded.title).toBe("Você passou do teto do mês");
    expect(exceeded.body).toBe("Gastou R$ 1.125,00 neste mês, R$ 125,00 acima de R$ 1.000,00.");
  });

  it("compra fora do padrão: o motivo mais forte vai no texto", () => {
    const rendered = renderNotification("unusual_transaction", {
      transactionId: "t",
      reasons: ["night", "amount"],
      amountCents: 8_900,
      merchantName: "iFood",
      categoryName: "Alimentação",
      occurredOn: "2026-10-23",
    });
    expect(rendered.title).toBe("Compra fora do padrão: R$ 89,00 em iFood");
    expect(rendered.body).toBe(
      "Foi de madrugada, horário em que você não costuma comprar. Foi você? Responda no app.",
    );
    const pet = renderNotification("unusual_transaction", {
      transactionId: "t",
      reasons: ["new_category"],
      amountCents: 45_000,
      merchantName: null,
      categoryName: "Pets",
      occurredOn: "2026-10-18",
    });
    expect(pet.title).toBe("Compra fora do padrão: R$ 450,00");
    expect(pet.body).toContain("primeira compra em Pets em 6 meses");
  });

  it("escapa HTML no e-mail", () => {
    const rendered = renderNotification("price_alert_triggered", {
      alertId: "a",
      symbol: "<b>X</b>",
      direction: "buy",
      targetPriceCents: 1,
      priceCents: 1,
    });
    expect(rendered.email!.html).not.toContain("<b>X</b>");
    expect(rendered.email!.html).toContain("&#60;b&#62;X&#60;/b&#62;");
  });

  it("todo tipo tem template com canal e texto", () => {
    for (const type of NOTIFICATION_TYPES) {
      expect(NOTIFICATION_TEMPLATES[type].channels.length).toBeGreaterThan(0);
    }
    expect(renderNotification("test", {}).title).toBe("Notificação de teste");
  });
});
