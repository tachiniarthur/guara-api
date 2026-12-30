import type { SpendingTransaction, Transaction } from "@/shared/schemas";
import type { TransactionItem } from "./transactions.service";

/** Lançamento como as rotas de contas e de gastos mostram. */
export function toSpendingTransaction(item: TransactionItem): SpendingTransaction {
  return {
    id: item.id,
    accountId: item.accountId,
    occurredOn: item.occurredOn,
    occurredAt: item.occurredAt,
    amountCents: item.amountCents,
    direction: item.direction,
    kind: item.kind,
    description: item.description,
    merchantName: item.merchantName,
    categoryId: item.categoryId,
    categorySource: item.categorySource,
  };
}

/** O mesmo, com a nota do usuário. */
export function toTransaction(item: TransactionItem): Transaction {
  return { ...toSpendingTransaction(item), note: item.note };
}
