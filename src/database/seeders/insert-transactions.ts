import { type DbExecutor, schema } from "@/infra/database";
import type { CategorizationService } from "@/modules/categories/categorization.service";
import { normalizeText } from "@/shared/categories";
import { chunk } from "@/shared/collections/chunk";
import type { SeedTransaction } from "./data/banking/banking.types";

const { transactions } = schema;

const INSERT_CHUNK = 500;

/** O que todo gerador dá; situação e parcelas são opcionais. */
type InsertableTransaction = Omit<
  SeedTransaction,
  "status" | "installmentNumber" | "installmentTotal" | "purchaseTotalCents" | "purchasedOn"
> &
  Partial<SeedTransaction>;

export interface InsertTransactionsInput {
  userId: string;
  /** Id da conta gravada, pela chave que o gerador usa. */
  accountIds: ReadonlyMap<string, string>;
  items: readonly InsertableTransaction[];
}

export interface InsertedTransaction {
  id: string;
  occurredOn: string;
}

/** Grava os lançamentos sorteados, categorizados como no sync. */
export async function insertTransactions(
  tx: DbExecutor,
  categorization: CategorizationService,
  { userId, accountIds, items }: InsertTransactionsInput,
): Promise<InsertedTransaction[]> {
  const merchantKeyOf = (item: InsertableTransaction) =>
    item.merchantName ? normalizeText(item.merchantName) : null;
  const decisions = await categorization.categorize(
    tx,
    userId,
    items.map((item) => ({
      key: item.providerTransactionId,
      description: item.description,
      merchantKey: merchantKeyOf(item),
      providerCategory: item.providerCategory,
      accountId: accountIds.get(item.account)!,
      amountCents: item.amountCents,
      direction: item.direction,
    })),
  );
  const decisionOf = new Map(decisions.map((decision) => [decision.key, decision]));
  const rows = items.map(({ account, ...item }) => {
    const decision = decisionOf.get(item.providerTransactionId);
    return {
      ...item,
      userId,
      accountId: accountIds.get(account)!,
      merchantKey: merchantKeyOf({ account, ...item }),
      categoryId: decision?.categoryId ?? null,
      categorySource: decision?.source ?? null,
    };
  });
  const inserted: InsertedTransaction[] = [];
  for (const batch of chunk(rows, INSERT_CHUNK)) {
    inserted.push(
      ...(await tx
        .insert(transactions)
        .values(batch)
        .returning({ id: transactions.id, occurredOn: transactions.occurredOn })),
    );
  }
  return inserted;
}
