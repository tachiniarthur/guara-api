import { addDaysToDayKey } from "../dates";
import type { UnusualReason } from "../notifications/templates";

/**
 * Compras fora do padrão (E09), TS puro. Regras PROVISÓRIAS:
 *
 * - Histórico mínimo: só avisa com pelo menos 30 dias de lançamentos antes da compra.
 * - Valor: acima de R$ 100 e de 3× a mediana dos últimos 90 dias do mesmo estabelecimento (com
 *   pelo menos 3 compras); sem esse histórico, da categoria (também com pelo menos 3).
 * - Madrugada: entre 0h e 5h (São Paulo), acima de R$ 50, sem nenhuma compra nesse horário nos
 *   últimos 90 dias. Compra sem hora fica fora.
 * - Categoria nova: acima de R$ 300, sem compra na categoria (de cima) nos últimos 180 dias.
 * - Possível duplicidade: mesmo estabelecimento e mesmo valor em até 24 h.
 */

export interface PurchaseForAnomaly {
  id: string;
  /** Dia em São Paulo. */
  occurredOn: string;
  occurredAt: Date | null;
  amountCents: number;
  categoryId: string | null;
  merchantKey: string | null;
}

export const MIN_HISTORY_DAYS = 30;
const AMOUNT_WINDOW_DAYS = 90;
const NIGHT_WINDOW_DAYS = 90;
const NEW_CATEGORY_WINDOW_DAYS = 180;
const AMOUNT_MIN_CENTS = 10_000;
const AMOUNT_FACTOR = 3;
const NIGHT_MIN_CENTS = 5_000;
const NIGHT_END_HOUR = 5;
const NEW_CATEGORY_MIN_CENTS = 30_000;
const MIN_SAMPLES = 3;
const DAY_MS = 86_400_000;

/** Ordem do motivo mais forte para o mais fraco (o primeiro vai no texto do aviso). */
export const REASON_ORDER: readonly UnusualReason[] = [
  "amount",
  "night",
  "new_category",
  "duplicate",
];

/** Hora em São Paulo (UTC−3, sem horário de verão desde 2019). */
export const saoPauloHour = (date: Date) => (date.getUTCHours() + 21) % 24;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}

/** A compra veio antes do candidato (mesmo dia sem hora conta como antes, menos ele mesmo). */
function before(item: PurchaseForAnomaly, candidate: PurchaseForAnomaly): boolean {
  if (item.id === candidate.id) return false;
  if (item.occurredAt && candidate.occurredAt) return item.occurredAt < candidate.occurredAt;
  return item.occurredOn <= candidate.occurredOn;
}

/**
 * Motivos para a compra ser fora do padrão, do mais forte ao mais fraco (vazio = normal).
 * `history`: compras em débito do usuário (pode conter o candidato e as do mesmo lote);
 * `firstTransactionOn`: dia do lançamento mais antigo do usuário; `topCategoryOf`: categoria de
 * cima de cada id.
 */
export function unusualReasons(
  candidate: PurchaseForAnomaly,
  history: readonly PurchaseForAnomaly[],
  firstTransactionOn: string | null,
  topCategoryOf: (categoryId: string) => string = (id) => id,
): UnusualReason[] {
  if (!firstTransactionOn) return [];
  if (firstTransactionOn > addDaysToDayKey(candidate.occurredOn, -MIN_HISTORY_DAYS)) return [];
  const previous = history.filter((item) => before(item, candidate));
  const since = (days: number) => addDaysToDayKey(candidate.occurredOn, -days);
  const reasons = new Set<UnusualReason>();

  // Valor muito acima do normal do estabelecimento (ou da categoria).
  if (candidate.amountCents > AMOUNT_MIN_CENTS) {
    const recent = previous.filter((item) => item.occurredOn >= since(AMOUNT_WINDOW_DAYS));
    const sameMerchant = candidate.merchantKey
      ? recent.filter((item) => item.merchantKey === candidate.merchantKey)
      : [];
    const sameCategory = candidate.categoryId
      ? recent.filter((item) => item.categoryId === candidate.categoryId)
      : [];
    const sample =
      sameMerchant.length >= MIN_SAMPLES
        ? sameMerchant
        : sameCategory.length >= MIN_SAMPLES
          ? sameCategory
          : null;
    if (
      sample &&
      candidate.amountCents > AMOUNT_FACTOR * median(sample.map((i) => i.amountCents))
    ) {
      reasons.add("amount");
    }
  }

  // Madrugada sem precedente.
  if (
    candidate.occurredAt &&
    saoPauloHour(candidate.occurredAt) < NIGHT_END_HOUR &&
    candidate.amountCents > NIGHT_MIN_CENTS &&
    !previous.some(
      (item) =>
        item.occurredOn >= since(NIGHT_WINDOW_DAYS) &&
        item.occurredAt !== null &&
        saoPauloHour(item.occurredAt) < NIGHT_END_HOUR,
    )
  ) {
    reasons.add("night");
  }

  // Categoria nova.
  if (candidate.categoryId && candidate.amountCents > NEW_CATEGORY_MIN_CENTS) {
    const top = topCategoryOf(candidate.categoryId);
    const used = previous.some(
      (item) =>
        item.categoryId !== null &&
        item.occurredOn >= since(NEW_CATEGORY_WINDOW_DAYS) &&
        topCategoryOf(item.categoryId) === top,
    );
    if (!used) reasons.add("new_category");
  }

  // Possível duplicidade: mesmo lugar e valor em até 24 h.
  if (candidate.merchantKey) {
    const duplicate = previous.some((item) => {
      if (item.merchantKey !== candidate.merchantKey) return false;
      if (item.amountCents !== candidate.amountCents) return false;
      if (item.occurredAt && candidate.occurredAt) {
        return candidate.occurredAt.getTime() - item.occurredAt.getTime() <= DAY_MS;
      }
      return item.occurredOn === candidate.occurredOn;
    });
    if (duplicate) reasons.add("duplicate");
  }

  return REASON_ORDER.filter((reason) => reasons.has(reason));
}
