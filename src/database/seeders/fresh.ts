import { and, eq, inArray, like, or } from "drizzle-orm";
import { type Db, type DbExecutor, schema } from "@/infra/database";

const {
  bankAccounts,
  bankConnections,
  budgetNotices,
  belongings,
  budgets,
  goals,
  investmentPositions,
  notifications,
  portfolioSnapshots,
  priceAlerts,
  simulations,
  subscriptions,
  transactions,
  unusualTransactions,
} = schema;

/** Começo da chave dos avisos que os próprios seeders gravam. */
export const SEED_DEDUPE_PREFIX = "seed:";

/**
 * `--fresh`: apaga o que os seeders gravam para o usuário, antes de gravar de novo. Sai o banco
 * fictício (com contas, lançamentos, faturas e compras fora do padrão), as assinaturas
 * detectadas, as posições manuais, o histórico do patrimônio, bens, metas, simulações, tetos e
 * alertas, com os avisos que eles geraram. Nada do Open Finance (`malvo`) e nada global (taxas, catálogo) sai.
 */
export async function clearSeededData(db: Db, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await clearSeededNotifications(tx, userId);
    await tx
      .delete(bankConnections)
      .where(and(eq(bankConnections.userId, userId), eq(bankConnections.provider, "dev_seed")));
    await tx
      .delete(subscriptions)
      .where(and(eq(subscriptions.userId, userId), eq(subscriptions.source, "detected")));
    await tx.delete(goals).where(eq(goals.userId, userId));
    await tx.delete(simulations).where(eq(simulations.userId, userId));
    await tx
      .delete(investmentPositions)
      .where(and(eq(investmentPositions.userId, userId), eq(investmentPositions.source, "manual")));
    await tx.delete(portfolioSnapshots).where(eq(portfolioSnapshots.userId, userId));
    await tx.delete(belongings).where(eq(belongings.userId, userId));
    await tx.delete(budgets).where(eq(budgets.userId, userId));
    await tx.delete(priceAlerts).where(eq(priceAlerts.userId, userId));
  });
}

/**
 * Os avisos dos lançamentos fictícios, dos tetos e das personas. Sai antes do resto: é pela
 * compra e pelo teto que se chega ao aviso, e a compra nova tem outro id.
 */
async function clearSeededNotifications(tx: DbExecutor, userId: string): Promise<void> {
  const fromSeededPurchases = tx
    .select({ id: unusualTransactions.notificationId })
    .from(unusualTransactions)
    .innerJoin(transactions, eq(transactions.id, unusualTransactions.transactionId))
    .innerJoin(bankAccounts, eq(bankAccounts.id, transactions.accountId))
    .innerJoin(bankConnections, eq(bankConnections.id, bankAccounts.connectionId))
    .where(and(eq(unusualTransactions.userId, userId), eq(bankConnections.provider, "dev_seed")));
  const fromBudgets = tx
    .select({ id: budgetNotices.notificationId })
    .from(budgetNotices)
    .where(eq(budgetNotices.userId, userId));
  await tx
    .delete(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        or(
          inArray(notifications.id, fromSeededPurchases),
          inArray(notifications.id, fromBudgets),
          like(notifications.dedupeKey, `${SEED_DEDUPE_PREFIX}%`),
        ),
      ),
    );
}

/** Se o usuário já tem os dados dos seeders (o banco fictício). */
export async function hasSeededData(db: Db, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: bankConnections.id })
    .from(bankConnections)
    .where(and(eq(bankConnections.userId, userId), eq(bankConnections.provider, "dev_seed")))
    .limit(1);
  return row !== undefined;
}
