import { Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { type DbExecutor, lockUserResource, schema } from "@/infra/database";

const { subscriptions } = schema;

export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type NewSubscription = Omit<
  typeof subscriptions.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/** SQL das assinaturas. Todo método filtra por `userId`, além do RLS. */
@Injectable()
export class SubscriptionsRepository {
  list(db: DbExecutor, userId: string, status?: string): Promise<SubscriptionRow[]> {
    return db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, userId),
          status ? eq(subscriptions.status, status) : ne(subscriptions.status, "ignored"),
        ),
      )
      .orderBy(asc(subscriptions.nextChargeOn), asc(subscriptions.name), asc(subscriptions.id));
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<SubscriptionRow | null> {
    const [row] = await db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.userId, userId), eq(subscriptions.id, id)));
    return row ?? null;
  }

  byMerchantKeys(db: DbExecutor, userId: string, keys: string[]): Promise<SubscriptionRow[]> {
    if (keys.length === 0) return Promise.resolve([]);
    return db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.userId, userId), inArray(subscriptions.merchantKey, keys)));
  }

  /** Estabelecimentos das assinaturas não ignoradas (ativas e paradas). */
  async merchantKeys(db: DbExecutor, userId: string): Promise<string[]> {
    const rows = await db
      .select({ merchantKey: subscriptions.merchantKey })
      .from(subscriptions)
      .where(and(eq(subscriptions.userId, userId), ne(subscriptions.status, "ignored")));
    return rows.map((row) => row.merchantKey);
  }

  /** Cadastradas à mão, em qualquer situação: a ignorada pode voltar a valer. */
  countManual(db: DbExecutor, userId: string): Promise<number> {
    return db.$count(
      subscriptions,
      and(eq(subscriptions.userId, userId), eq(subscriptions.source, "manual")),
    );
  }

  /** Serializa quem cadastra ou renomeia: o nome é conferido antes de gravar. */
  lockUserSubscriptions(db: DbExecutor, userId: string): Promise<void> {
    return lockUserResource(db, "subscriptions", userId);
  }

  async insert(db: DbExecutor, userId: string, values: NewSubscription): Promise<SubscriptionRow> {
    const [row] = await db
      .insert(subscriptions)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async update(
    db: DbExecutor,
    userId: string,
    id: string,
    patch: Partial<NewSubscription>,
  ): Promise<SubscriptionRow | null> {
    const [row] = await db
      .update(subscriptions)
      .set(patch)
      .where(and(eq(subscriptions.userId, userId), eq(subscriptions.id, id)))
      .returning();
    return row ?? null;
  }

  async remove(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(subscriptions)
      .where(and(eq(subscriptions.userId, userId), eq(subscriptions.id, id)))
      .returning({ id: subscriptions.id });
    return rows.length > 0;
  }
}
