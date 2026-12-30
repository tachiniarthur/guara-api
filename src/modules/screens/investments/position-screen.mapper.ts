import {
  EMPTY_LABEL,
  changeDirection,
  dayLabel,
  decimalMoneyLabel,
  moneyLabel,
  moneyValue,
  trimDecimal,
  withSign,
} from "@/shared/format";
import { exchangeLabel } from "@/shared/portfolio";
import type { Position, PositionScreenResponse } from "@/shared/schemas";
import { toPositionItem } from "./position-item";

/** A página de uma posição: o cadastro, o valor de hoje e o que preenche os formulários. */
export function toPositionScreen(position: Position): PositionScreenResponse {
  const { gainCents, micCode } = position;
  const { originDetail: _originDetail, ...item } = toPositionItem(position);
  return {
    ...item,
    description: position.symbol ? position.name : item.instrumentLabel,
    averagePrice: item.averagePrice && detailedAveragePrice(position, item.averagePrice),
    isManual: position.source === "manual",
    hasTicker: position.symbol !== null,
    exchangeLabel: micCode && exchangeLabel(micCode),
    price: priceLabel(position),
    averagePriceBrl: position.symbol ? moneyValue(position.averagePriceCents) : null,
    cost: moneyValue(position.costCents),
    gain: {
      formatted:
        gainCents === null ? EMPTY_LABEL : withSign(gainCents, moneyLabel(Math.abs(gainCents))),
      direction: changeDirection(gainCents),
    },
    valuedLabel: valuedLabel(position),
    isValueStale: position.manualValueStale,
    form: {
      name: position.name,
      quantity: trimDecimal(position.quantity),
      averagePriceCents: position.averagePriceCents,
      manualValueCents: position.manualValueCents,
      currency: position.currency,
    },
  };
}

/** Preço médio em dólar mostra também o valor em reais. */
function detailedAveragePrice(position: Position, averagePrice: string): string {
  return position.micCode && position.originalAveragePrice
    ? `${averagePrice} (${moneyLabel(position.averagePriceCents)})`
    : moneyLabel(position.averagePriceCents);
}

function priceLabel({ micCode, originalPrice, priceCents }: Position): string | null {
  if (micCode && originalPrice) return decimalMoneyLabel(originalPrice, "USD");
  return priceCents ? moneyLabel(priceCents) : null;
}

function valuedLabel({ valueCents, valuationSource, valuedOn }: Position): string {
  if (valueCents === null) return "Sem valor";
  const day = valuedOn ? dayLabel(valuedOn, "dd/MM") : EMPTY_LABEL;
  if (valuationSource === "quote") return `Cotação de ${day}`;
  if (valuationSource === "institution") return `Valor da instituição em ${day}`;
  return `Valor informado em ${day}`;
}
