import { dayKeyInSaoPaulo } from "@/shared/dates";
import { dateLabel, dayLabel, moneyValue, relativeInstantLabel } from "@/shared/format";
import type { HistoryResponse, PriceAlert, PriceAlertScreenResponse } from "@/shared/schemas";
import { toPriceAlertRow } from "./price-alert-row";

/** Fechamentos mostrados no gráfico. */
const CHART_POINTS = 30;

/** Um alerta de preço. `history` é `null` quando não há histórico do ativo. */
export function toPriceAlertScreen(
  alert: PriceAlert,
  history: HistoryResponse | null,
  now: Date,
): PriceAlertScreenResponse {
  const { currency, targetPriceCents, currentPriceCents, quotedAt } = alert;
  const isSale = alert.direction === "sell";
  const row = toPriceAlertRow(alert);
  const target = moneyValue(targetPriceCents, currency);
  const trigger = toTrigger(alert, now);
  return {
    ...row,
    micCode: alert.micCode,
    currency,
    target,
    targetHint: isSale ? "avisar quando subir até" : "avisar quando cair até",
    current: moneyValue(currentPriceCents, currency),
    currentHint: quotedAt ? quoteTimeLabel(quotedAt, now) : "",
    distance: moneyValue(
      currentPriceCents === null ? null : Math.abs(targetPriceCents - currentPriceCents),
      currency,
    ),
    details: [
      {
        label: "Tipo",
        value: isSale ? "Venda · avisar quando subir" : "Compra · avisar quando cair",
      },
      { label: "Criado em", value: dateLabel(alert.createdAt) },
      { label: "Onde avisa", value: "Nos canais ligados em Configurações" },
      {
        label: "Situação",
        value: trigger ? "Pausado depois do aviso" : "Ativo · confere a cada cotação",
      },
    ],
    tip: trigger
      ? `O ${alert.symbol} chegou ao alvo de ${target.formatted} (${trigger.whenLabel}). ` +
        "Já te avisei e pausei o alerta: quer renovar com outro alvo ou encerrar?"
      : `Estou de olho: confiro o ${alert.symbol} a cada cotação e aviso uma vez quando chegar a ` +
        `${target.formatted}.`,
    history: toPriceHistory(alert, history),
    trigger,
  };
}

/** "às 14:30"; de outro dia, com a data ("5 nov, 14:30"). */
function quoteTimeLabel(quotedAt: string, now: Date): string {
  const isToday = dayKeyInSaoPaulo(new Date(quotedAt)) === dayKeyInSaoPaulo(now);
  return isToday ? `às ${dateLabel(quotedAt, "HH:mm")}` : relativeInstantLabel(quotedAt, now);
}

function toTrigger(alert: PriceAlert, now: Date): PriceAlertScreenResponse["trigger"] {
  if (alert.triggeredAt === null) return null;
  return {
    price: moneyValue(alert.triggeredPriceCents, alert.currency),
    whenLabel: relativeInstantLabel(alert.triggeredAt, now),
  };
}

function toPriceHistory(
  { symbol, currency, currentPriceCents, targetPriceCents }: PriceAlert,
  history: HistoryResponse | null,
): PriceAlertScreenResponse["history"] {
  const prices = (history?.points ?? [])
    .flatMap(({ date, closeCents }) =>
      closeCents === null ? [] : [{ label: dayLabel(date, "dd/MM"), closeCents }],
    )
    .slice(-CHART_POINTS);
  if (prices.length === 0 && currentPriceCents !== null) {
    prices.push({ label: "hoje", closeCents: currentPriceCents });
  }
  const closes = prices.map(({ closeCents }) => closeCents);
  const lowest = moneyValue(closes.length ? Math.min(...closes) : null, currency);
  const highest = moneyValue(closes.length ? Math.max(...closes) : null, currency);
  const current = moneyValue(currentPriceCents, currency).formatted;
  const target = moneyValue(targetPriceCents, currency).formatted;
  return {
    description:
      `${symbol} nos últimos 30 dias: mínima ${lowest.formatted}, máxima ${highest.formatted}, ` +
      `agora ${current}; linha do alvo em ${target}`,
    prices,
    lowest,
    highest,
  };
}
