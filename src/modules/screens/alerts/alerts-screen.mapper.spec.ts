import type { PriceAlert } from "@/shared/schemas";
import { type AlertsScreenSources, toAlertsScreen } from "./alerts-screen.mapper";
import { toPriceAlertRow } from "./price-alert-row";
import { toPriceAlertScreen } from "./price-alert-screen.mapper";

const NOW = new Date("2026-11-17T18:00:00Z");
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;

const alert: PriceAlert = {
  id: "a1",
  symbol: "PETR4",
  micCode: null,
  currency: "BRL",
  assetName: "Petrobras PN",
  direction: "buy",
  targetPriceCents: 3_400,
  status: "active",
  currentPriceCents: 3_782,
  quotedAt: "2026-11-17T17:30:00.000Z",
  distanceCents: -382,
  distancePct: "-10.10",
  triggeredAt: null,
  triggeredPriceCents: null,
  createdAt: "2026-10-01T12:00:00.000Z",
  updatedAt: "2026-10-01T12:00:00.000Z",
};

describe("toPriceAlertRow", () => {
  it("ativo: condição, distância e progresso", () => {
    expect(plain(toPriceAlertRow(alert))).toEqual({
      id: "a1",
      symbol: "PETR4",
      direction: "buy",
      status: "active",
      condition: "Quando cair a R$ 34,00 · agora R$ 37,82",
      progressPct: 90,
      distanceLabel: "Faltam 10,1%",
    });
  });

  it("sem cotação agora: não inventa distância", () => {
    const row = toPriceAlertRow({
      ...alert,
      direction: "sell",
      currentPriceCents: null,
      distancePct: null,
    });
    expect(plain(row)).toMatchObject({
      condition: "Quando subir a R$ 34,00 · agora —",
      progressPct: 0,
      distanceLabel: "Sem cotação agora",
    });
  });

  it("disparado", () => {
    const row = toPriceAlertRow({ ...alert, status: "triggered", triggeredPriceCents: 3_395 });
    expect(plain(row)).toMatchObject({
      condition: "Disparou a R$ 33,95 · alvo R$ 34,00",
      progressPct: 100,
      distanceLabel: "Disparou",
    });
  });
});

describe("toPriceAlertScreen", () => {
  it("histórico: só dias com fechamento, com mínima e máxima", () => {
    const screen = plain(
      toPriceAlertScreen(
        alert,
        {
          symbol: "PETR4",
          requestedRange: "1mo",
          range: "1mo",
          limitedByPlan: false,
          points: [
            { date: "2026-11-13", closeCents: 3_900 },
            { date: "2026-11-14", closeCents: null },
            { date: "2026-11-17", closeCents: 3_782 },
          ],
        },
        NOW,
      ),
    );
    expect(screen.history.prices).toEqual([
      { label: "13/11", closeCents: 3_900 },
      { label: "17/11", closeCents: 3_782 },
    ]);
    expect(screen).toMatchObject({
      currentHint: "às 14:30",
      distance: { cents: 382, formatted: "R$ 3,82" },
      trigger: null,
    });
    expect(screen.history.lowest.formatted).toBe("R$ 37,82");
  });

  it("ativo dos EUA sem histórico: valores em dólar e só o preço de agora", () => {
    const usd = { ...alert, symbol: "AAPL", micCode: "XNAS", currency: "USD" };
    const screen = plain(toPriceAlertScreen(usd, null, NOW));
    expect(screen.target.formatted).toBe("US$ 34,00");
    expect(screen.history.prices).toEqual([{ label: "hoje", closeCents: 3_782 }]);
  });

  it("disparado: diz a hora real do aviso", () => {
    const screen = plain(
      toPriceAlertScreen(
        {
          ...alert,
          status: "triggered",
          triggeredAt: "2026-11-16T18:12:00.000Z",
          triggeredPriceCents: 3_395,
        },
        null,
        NOW,
      ),
    );
    expect(screen.trigger).toEqual({
      price: { cents: 3_395, formatted: "R$ 33,95" },
      whenLabel: "Ontem, 15:12",
    });
    expect(screen.tip).toContain("(Ontem, 15:12)");
  });
});

describe("toAlertsScreen", () => {
  it("conta tetos e alertas e guarda no histórico só os avisos", () => {
    const sources = {
      budgets: { month: "2026-11", items: [] },
      activeAlerts: [alert],
      notifications: [
        { id: "n1", type: "budget_exceeded", title: "Teto", createdAt: NOW.toISOString() },
        { id: "n2", type: "report_ready", title: "Relatório", createdAt: NOW.toISOString() },
      ],
    } as unknown as AlertsScreenSources;
    const screen = toAlertsScreen(sources, NOW);
    expect(screen.caption).toBe("0 tetos de gasto e 1 alerta de preço ativo");
    expect(screen.history).toEqual([{ id: "n1", text: "Teto", whenLabel: "Hoje, 15:00" }]);
  });
});
