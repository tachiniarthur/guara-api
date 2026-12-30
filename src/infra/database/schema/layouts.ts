import { sql } from "drizzle-orm";
import { check, integer, jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { ownerPolicies, timestamps, userIdColumn } from "./_shared";

/**
 * Layout personalizado de uma tela (Início, Gastos): ordem, tamanho e visibilidade dos blocos que
 * já existem. Só a disposição: esconder um bloco não apaga dado nenhum. `version` é a versão do
 * formato no app; blocos que o app não conhece mais são ignorados na leitura e os novos entram
 * na posição padrão.
 */
export const uiLayouts = pgTable(
  "ui_layouts",
  {
    userId: userIdColumn(),
    screen: text("screen").notNull(),
    version: integer("version").notNull(),
    /** Blocos na ordem da tela, no formato de `layoutBlockSchema` (validado pela API). */
    blocks: jsonb("blocks").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ name: "ui_layouts_pkey", columns: [t.userId, t.screen] }),
    check("ui_layouts_screen_check", sql`${t.screen} in ('home', 'spending')`),
    check("ui_layouts_version_check", sql`${t.version} >= 1`),
    ...ownerPolicies("ui_layouts", t.userId),
  ],
).enableRLS();

export type UiLayoutRow = typeof uiLayouts.$inferSelect;
