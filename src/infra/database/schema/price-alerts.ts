import { sql } from "drizzle-orm";
import { bigint, check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { ownerPolicies, timestamps, userIdColumn } from "./_shared";

/**
 * Alertas de preço: compra (avisar quando cair até o alvo) ou venda (quando subir até o alvo)
 * para um ativo do catálogo. O worker checa depois de cada `refresh-quotes` e dispara uma vez
 * só: `active` → `triggered` num `UPDATE ... WHERE status = 'active'`, na mesma transação do
 * `notify()`. Alerta disparado não volta a ficar ativo (crie outro).
 */
export const priceAlerts = pgTable(
  "price_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    symbol: text("symbol").notNull(),
    direction: text("direction").notNull(),
    targetPriceCents: bigint("target_price_cents", { mode: "number" }).notNull(),
    status: text("status").notNull().default("active"),
    triggeredAt: timestamp("triggered_at", { withTimezone: true, mode: "date" }),
    triggeredPriceCents: bigint("triggered_price_cents", { mode: "number" }),
    ...timestamps,
  },
  (t) => [
    index("price_alerts_user_id_created_at_idx").on(t.userId, t.createdAt.desc(), t.id.desc()),
    index("price_alerts_active_symbol_idx")
      .on(t.symbol)
      .where(sql`${t.status} = 'active'`),
    check("price_alerts_direction_check", sql`${t.direction} in ('buy', 'sell')`),
    check("price_alerts_status_check", sql`${t.status} in ('active', 'triggered')`),
    check("price_alerts_target_check", sql`${t.targetPriceCents} > 0`),
    check(
      "price_alerts_triggered_check",
      sql`(${t.status} = 'triggered') = (${t.triggeredAt} is not null and ${t.triggeredPriceCents} is not null)`,
    ),
    ...ownerPolicies("price_alerts", t.userId),
  ],
).enableRLS();

export type PriceAlertRow = typeof priceAlerts.$inferSelect;
