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
  /** Quando chegou ao Guará (ISO). */
  createdAt: string;
}

const MIN_HISTORY_DAYS = 30;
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
const REASON_ORDER: readonly UnusualReason[] = ["amount", "night", "new_category", "duplicate"];

/** Hora em São Paulo (UTC−3, sem horário de verão desde 2019). */
const saoPauloHour = (date: Date) => (date.getUTCHours() + 21) % 24;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}

/**
 * A compra veio antes do candidato. Sem hora ou na mesma hora, vale a que chegou antes ao Guará;
 * as que chegaram juntas desempatam pelo id.
 */
function isBefore(item: PurchaseForAnomaly, candidate: PurchaseForAnomaly): boolean {
  if (item.occurredAt && candidate.occurredAt) {
    const difference = item.occurredAt.getTime() - candidate.occurredAt.getTime();
    if (difference !== 0) return difference < 0;
  } else if (item.occurredOn !== candidate.occurredOn) {
    return item.occurredOn < candidate.occurredOn;
  }
  if (item.createdAt !== candidate.createdAt) return item.createdAt < candidate.createdAt;
  return item.id < candidate.id;
}

/** A compra avaliada e as que vieram antes dela. */
interface AnomalyContext {
  candidate: PurchaseForAnomaly;
  previous: readonly PurchaseForAnomaly[];
  topCategoryOf: (categoryId: string) => string;
}

const previousSince = ({ candidate, previous }: AnomalyContext, days: number) => {
  const start = addDaysToDayKey(candidate.occurredOn, -days);
  return previous.filter((item) => item.occurredOn >= start);
};

const isAtNight = (item: PurchaseForAnomaly): boolean =>
  item.occurredAt !== null && saoPauloHour(item.occurredAt) < NIGHT_END_HOUR;

/** Valor muito acima do normal do estabelecimento; sem histórico dele, da categoria. */
function isUnusualAmount(context: AnomalyContext): boolean {
  const { candidate } = context;
  if (candidate.amountCents <= AMOUNT_MIN_CENTS) return false;
  const recent = previousSince(context, AMOUNT_WINDOW_DAYS);
  const samples = [
    candidate.merchantKey
      ? recent.filter((item) => item.merchantKey === candidate.merchantKey)
      : [],
    candidate.categoryId ? recent.filter((item) => item.categoryId === candidate.categoryId) : [],
  ];
  const sample = samples.find((items) => items.length >= MIN_SAMPLES);
  if (!sample) return false;
  return candidate.amountCents > AMOUNT_FACTOR * median(sample.map((item) => item.amountCents));
}

/** Compra de madrugada sem nenhuma outra nesse horário nos últimos meses. */
function isUnusualNight(context: AnomalyContext): boolean {
  const { candidate } = context;
  if (!isAtNight(candidate) || candidate.amountCents <= NIGHT_MIN_CENTS) return false;
  return !previousSince(context, NIGHT_WINDOW_DAYS).some(isAtNight);
}

function isNewCategory(context: AnomalyContext): boolean {
  const { candidate, topCategoryOf } = context;
  if (!candidate.categoryId || candidate.amountCents <= NEW_CATEGORY_MIN_CENTS) return false;
  const top = topCategoryOf(candidate.categoryId);
  return !previousSince(context, NEW_CATEGORY_WINDOW_DAYS).some(
    (item) => item.categoryId !== null && topCategoryOf(item.categoryId) === top,
  );
}

/** Mesmo estabelecimento e valor em até 24 h (no mesmo dia, quando falta a hora). */
function isPossibleDuplicate({ candidate, previous }: AnomalyContext): boolean {
  if (!candidate.merchantKey) return false;
  return previous.some((item) => {
    if (item.merchantKey !== candidate.merchantKey) return false;
    if (item.amountCents !== candidate.amountCents) return false;
    if (item.occurredAt && candidate.occurredAt) {
      return candidate.occurredAt.getTime() - item.occurredAt.getTime() <= DAY_MS;
    }
    return item.occurredOn === candidate.occurredOn;
  });
}

const REASON_CHECKS: Record<UnusualReason, (context: AnomalyContext) => boolean> = {
  amount: isUnusualAmount,
  night: isUnusualNight,
  new_category: isNewCategory,
  duplicate: isPossibleDuplicate,
};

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
  const previous = history.filter((item) => isBefore(item, candidate));
  const context: AnomalyContext = { candidate, previous, topCategoryOf };
  return REASON_ORDER.filter((reason) => REASON_CHECKS[reason](context));
}
