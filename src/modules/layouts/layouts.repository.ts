import { Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";
import type { LayoutBlock, LayoutScreen } from "@/shared/schemas";

const { uiLayouts } = schema;

export type LayoutRow = typeof uiLayouts.$inferSelect;

/** SQL dos layouts. Executor do `withUser()`: o RLS já limita ao usuário; filtra mesmo assim. */
@Injectable()
export class LayoutsRepository {
  async find(db: DbExecutor, userId: string, screen: LayoutScreen): Promise<LayoutRow | null> {
    const [row] = await db
      .select()
      .from(uiLayouts)
      .where(and(eq(uiLayouts.userId, userId), eq(uiLayouts.screen, screen)));
    return row ?? null;
  }

  async upsert(
    db: DbExecutor,
    userId: string,
    screen: LayoutScreen,
    layout: { version: number; blocks: LayoutBlock[] },
  ): Promise<LayoutRow> {
    const [row] = await db
      .insert(uiLayouts)
      .values({ userId, screen, version: layout.version, blocks: layout.blocks })
      .onConflictDoUpdate({
        target: [uiLayouts.userId, uiLayouts.screen],
        set: { version: layout.version, blocks: layout.blocks },
      })
      .returning();
    return row!;
  }

  async remove(db: DbExecutor, userId: string, screen: LayoutScreen): Promise<void> {
    await db
      .delete(uiLayouts)
      .where(and(eq(uiLayouts.userId, userId), eq(uiLayouts.screen, screen)));
  }
}
