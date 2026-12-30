import { Injectable } from "@nestjs/common";
import { and, count, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";
import type { NotificationType } from "@/shared/notifications";

const { notifications } = schema;

export type NotificationRow = typeof notifications.$inferSelect;
export type NewNotification = Pick<
  typeof notifications.$inferInsert,
  "userId" | "type" | "title" | "body" | "data" | "dedupeKey"
>;

/**
 * `created_at` truncado em milissegundos, para ordenar e paginar. O Postgres guarda
 * microssegundos e o `Date` do cursor só milissegundos: comparar com o valor cheio pularia
 * linhas (ex.: várias notificações criadas na mesma transação têm o mesmo `now()`).
 */
const createdAtMs = sql`date_trunc('milliseconds', ${notifications.createdAt})`;

/** SQL da inbox. Recebe o executor do `withUser()` (ou o de serviço, no worker) e filtra por `userId`. */
@Injectable()
export class InboxRepository {
  /** Insere; com `dedupeKey` repetida para o usuário, não insere e devolve `null`. */
  async insert(db: DbExecutor, values: NewNotification): Promise<NotificationRow | null> {
    const [row] = await db
      .insert(notifications)
      .values(values)
      .onConflictDoNothing({ target: [notifications.userId, notifications.dedupeKey] })
      .returning();
    return row ?? null;
  }

  async findByDedupeKey(
    db: DbExecutor,
    userId: string,
    dedupeKey: string,
  ): Promise<NotificationRow | null> {
    const [row] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.dedupeKey, dedupeKey)))
      .limit(1);
    return row ?? null;
  }

  /** Página por `created_at desc, id desc`, depois da posição `after`. Busca `limit + 1`. */
  list(
    db: DbExecutor,
    userId: string,
    options: {
      limit: number;
      unread?: boolean;
      types?: NotificationType[];
      after?: { createdAt: Date; id: string };
    },
  ): Promise<NotificationRow[]> {
    return db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          options.unread ? isNull(notifications.readAt) : undefined,
          options.types ? inArray(notifications.type, options.types) : undefined,
          options.after
            ? sql`(${createdAtMs}, ${notifications.id}) < (${options.after.createdAt.toISOString()}::timestamptz, ${options.after.id}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(createdAtMs), desc(notifications.id))
      .limit(options.limit + 1);
  }

  async countUnread(db: DbExecutor, userId: string): Promise<number> {
    const [row] = await db
      .select({ count: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return row?.count ?? 0;
  }

  /** Quantas de cada tipo foram criadas entre `from` (inclusive) e `until`. */
  countByType(
    db: DbExecutor,
    userId: string,
    period: { from: Date; until: Date },
  ): Promise<{ type: string; count: number }[]> {
    return db
      .select({ type: notifications.type, count: count() })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          gte(notifications.createdAt, period.from),
          lt(notifications.createdAt, period.until),
        ),
      )
      .groupBy(notifications.type);
  }

  /** Marca como lida (mantém a data da primeira leitura). `false` se não existe. */
  async markRead(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .update(notifications)
      .set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
      .where(and(eq(notifications.userId, userId), eq(notifications.id, id)))
      .returning({ id: notifications.id });
    return rows.length > 0;
  }

  async markAllRead(db: DbExecutor, userId: string): Promise<number> {
    const rows = await db
      .update(notifications)
      .set({ readAt: sql`now()` })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return rows.length;
  }
}
