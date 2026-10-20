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
