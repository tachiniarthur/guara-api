import { Injectable } from "@nestjs/common";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { type DbExecutor, lockUserResource, schema } from "@/infra/database";
import type { CategoryRule } from "@/shared/schemas";

const { categoryRules } = schema;

export type CategoryRuleRow = typeof categoryRules.$inferSelect;
export type NewCategoryRule = Omit<
  typeof categoryRules.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/** SQL das regras de categorização. Todo método filtra por `userId`, além do RLS. */
@Injectable()
export class CategoryRulesRepository {
  list(db: DbExecutor, userId: string): Promise<CategoryRuleRow[]> {
    return db
      .select()
      .from(categoryRules)
      .where(eq(categoryRules.userId, userId))
      .orderBy(asc(categoryRules.createdAt), asc(categoryRules.id));
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<CategoryRuleRow | null> {
    const [row] = await db
      .select()
      .from(categoryRules)
      .where(and(eq(categoryRules.userId, userId), eq(categoryRules.id, id)));
    return row ?? null;
  }

  /** A regra do estabelecimento ou do texto que vale para qualquer conta. */
  async findForAnyAccount(
    db: DbExecutor,
    userId: string,
    matchType: CategoryRule["matchType"],
    pattern: string,
  ): Promise<CategoryRuleRow | null> {
    const [row] = await db
      .select()
      .from(categoryRules)
      .where(
        and(
          eq(categoryRules.userId, userId),
          eq(categoryRules.matchType, matchType),
          eq(categoryRules.pattern, pattern),
          isNull(categoryRules.accountId),
        ),
      );
    return row ?? null;
  }

  /** Serializa as criações do mesmo usuário (o teto de regras é conferido por contagem). */
  lockUserRules(db: DbExecutor, userId: string): Promise<void> {
    return lockUserResource(db, "category-rules", userId);
  }

  async countForUser(db: DbExecutor, userId: string): Promise<number> {
    const [row] = await db
      .select({ total: count() })
      .from(categoryRules)
      .where(eq(categoryRules.userId, userId));
    return row?.total ?? 0;
  }

  async insert(db: DbExecutor, userId: string, values: NewCategoryRule): Promise<CategoryRuleRow> {
    const [row] = await db
      .insert(categoryRules)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async update(
    db: DbExecutor,
    userId: string,
    id: string,
    patch: Partial<NewCategoryRule>,
  ): Promise<CategoryRuleRow | null> {
    const [row] = await db
      .update(categoryRules)
      .set(patch)
      .where(and(eq(categoryRules.userId, userId), eq(categoryRules.id, id)))
      .returning();
    return row ?? null;
  }

  async remove(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(categoryRules)
      .where(and(eq(categoryRules.userId, userId), eq(categoryRules.id, id)))
      .returning({ id: categoryRules.id });
    return rows.length > 0;
  }
}
