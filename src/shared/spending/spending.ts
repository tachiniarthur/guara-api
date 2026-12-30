/**
 * O que conta como gasto e como receita (contrato C1; E06, E08 e E16 usam a mesma regra).
 *
 * - Gasto: débitos de compra, tarifa e outro, menos os estornos (crédito de `refund`).
 * - Receita: créditos de receita e de outro.
 * - Fora dos dois: transferência entre contas próprias e pagamento de fatura (a compra no
 *   cartão já contou).
 */

export const TRANSACTION_DIRECTIONS = ["debit", "credit"] as const;
export type TransactionDirection = (typeof TRANSACTION_DIRECTIONS)[number];

export const TRANSACTION_KINDS = [
  "purchase",
  "transfer_own",
  "card_bill_payment",
  "refund",
  "fee",
  "income",
  "other",
] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

/** Débitos destes tipos somam no gasto. */
export const SPENDING_DEBIT_KINDS: readonly TransactionKind[] = ["purchase", "fee", "other"];
/** Créditos destes tipos descontam do gasto. */
export const SPENDING_CREDIT_KINDS: readonly TransactionKind[] = ["refund"];
/** Créditos destes tipos somam na receita. */
export const INCOME_CREDIT_KINDS: readonly TransactionKind[] = ["income", "other"];

/** Tipos que mexem no dinheiro da pessoa: fora transferência entre contas próprias e fatura. */
export const CASH_FLOW_KINDS: readonly TransactionKind[] = TRANSACTION_KINDS.filter(
  (kind) => kind !== "transfer_own" && kind !== "card_bill_payment",
);

export interface TransactionForTotals {
  direction: TransactionDirection;
  kind: TransactionKind;
  /** Sempre positivo. */
  amountCents: number;
}

/** Quanto o lançamento soma no gasto (negativo para estorno; 0 se não conta). */
export function spendingEffect(tx: TransactionForTotals): number {
  if (tx.direction === "debit" && SPENDING_DEBIT_KINDS.includes(tx.kind)) return tx.amountCents;
  if (tx.direction === "credit" && SPENDING_CREDIT_KINDS.includes(tx.kind)) return -tx.amountCents;
  return 0;
}

/** Quanto o lançamento soma na receita (0 se não conta). */
export function incomeEffect(tx: TransactionForTotals): number {
  return tx.direction === "credit" && INCOME_CREDIT_KINDS.includes(tx.kind) ? tx.amountCents : 0;
}
