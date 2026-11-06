import { and, eq } from "drizzle-orm";
import { type Db, schema } from "@/infra/database";

const {
  bankConnections,
  belongings,
  budgets,
  goals,
  investmentPositions,
  portfolioSnapshots,
  priceAlerts,
  simulations,
  subscriptions,
} = schema;

/**
 * `--fresh`: apaga o que os seeders gravam para o usuário, antes de gravar de novo. Sai o banco
 * fictício (com contas, lançamentos, faturas e compras fora do padrão), as assinaturas
 * detectadas, as posições manuais, o histórico do patrimônio, bens, metas, simulações, tetos e
 * alertas. Nada do Open Finance (`malvo`) e nada global (taxas, catálogo) sai.
 */
export async function clearSeededData(db: Db, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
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

/** Se o usuário já tem os dados dos seeders (o banco fictício). */
export async function hasSeededData(db: Db, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: bankConnections.id })
    .from(bankConnections)
    .where(and(eq(bankConnections.userId, userId), eq(bankConnections.provider, "dev_seed")))
    .limit(1);
  return row !== undefined;
}
