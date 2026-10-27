import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { ownedParentPolicies, ownerPolicies, timestamps, userIdColumn } from "./_shared";
import { transactions } from "./banking";
import { notifications } from "./notifications";

/**
 * Compras fora do padrão (E09): uma linha por lançamento marcado, com os motivos (`amount`,
 * `night`, `new_category`, `duplicate`). O usuário responde "reconheço" ou "não reconheço";
 * o app não contesta nada, só orienta a falar com o banco.
 */
export const unusualTransactions = pgTable(
  "unusual_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    reasons: text("reasons").array().notNull(),
    /** Números que levaram ao aviso (mediana, horário...), para mostrar e auditar. */
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("pending"),
    notificationId: uuid("notification_id").references(() => notifications.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
    ...timestamps,
  },
  (t) => [
    unique("unusual_transactions_transaction_id_key").on(t.transactionId),
    index("unusual_transactions_user_id_status_idx").on(t.userId, t.status, t.createdAt.desc()),
    index("unusual_transactions_notification_id_idx").on(t.notificationId),
    check(
      "unusual_transactions_reasons_check",
      sql`cardinality(${t.reasons}) >= 1 and ${t.reasons} <@ array['amount', 'night', 'new_category', 'duplicate']::text[]`,
    ),
    check(
      "unusual_transactions_status_check",
      sql`${t.status} in ('pending', 'recognized', 'not_recognized')`,
    ),
    check(
      "unusual_transactions_resolved_check",
      sql`(${t.status} = 'pending') = (${t.resolvedAt} is null)`,
    ),
    ...ownerPolicies("unusual_transactions", t.userId),
    ...ownedParentPolicies("unusual_transactions", t.transactionId, {
      table: "transactions",
      id: "id",
      userId: "user_id",
    }),
  ],
).enableRLS();

export type UnusualTransactionRow = typeof unusualTransactions.$inferSelect;
