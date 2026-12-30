import { Injectable } from "@nestjs/common";
import { and, desc, eq } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";
import type { Anomaly } from "@/shared/schemas";

const { unusualTransactions } = schema;

export type UnusualTransactionRow = typeof unusualTransactions.$inferSelect;

/** SQL das compras fora do padrão. Todo método filtra por `userId`, além do RLS. */
@Injectable()
export class AnomaliesRepository {
  /** Da marcada por último à mais antiga, até `limit`. */
  list(
    db: DbExecutor,
    userId: string,
    { status, limit }: { status?: Anomaly["status"]; limit: number },
  ): Promise<UnusualTransactionRow[]> {
    return db
      .select()
      .from(unusualTransactions)
      .where(
        and(
          eq(unusualTransactions.userId, userId),
          status ? eq(unusualTransactions.status, status) : undefined,
        ),
      )
      .orderBy(desc(unusualTransactions.createdAt), desc(unusualTransactions.id))
      .limit(limit);
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<UnusualTransactionRow | null> {
    const [row] = await db
      .select()
      .from(unusualTransactions)
      .where(and(eq(unusualTransactions.userId, userId), eq(unusualTransactions.id, id)));
    return row ?? null;
  }

  /** Marca o lançamento se ainda não foi. `id` da linha nova, ou `null` se já existia. */
  async claim(
    db: DbExecutor,
    userId: string,
    transactionId: string,
    reasons: string[],
    details: Record<string, unknown>,
  ): Promise<string | null> {
    const [row] = await db
      .insert(unusualTransactions)
      .values({ userId, transactionId, reasons, details })
      .onConflictDoNothing({ target: unusualTransactions.transactionId })
      .returning({ id: unusualTransactions.id });
    return row?.id ?? null;
  }

  async linkNotification(
    db: DbExecutor,
    userId: string,
    id: string,
    notificationId: string,
  ): Promise<void> {
    await db
      .update(unusualTransactions)
      .set({ notificationId })
      .where(and(eq(unusualTransactions.userId, userId), eq(unusualTransactions.id, id)));
  }

  async resolve(
    db: DbExecutor,
    userId: string,
    id: string,
    status: "recognized" | "not_recognized",
  ): Promise<UnusualTransactionRow | null> {
    const [row] = await db
      .update(unusualTransactions)
      .set({ status, resolvedAt: new Date() })
      .where(and(eq(unusualTransactions.userId, userId), eq(unusualTransactions.id, id)))
      .returning();
    return row ?? null;
  }
}
