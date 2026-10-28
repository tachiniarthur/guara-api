import { Injectable } from "@nestjs/common";
import { and, asc, eq, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";
import type { SpecialistId } from "@/shared/ai";
import type { BillingPeriod } from "@/shared/plans";

const { planAssistants, planSubscriptions, planUsage } = schema;

export type PlanSubscriptionRow = typeof planSubscriptions.$inferSelect;
export type PlanCounter = "ai_questions" | "simulation_runs";

/** SQL dos planos. Recebe o executor do `withUser()` e filtra por `userId`. */
@Injectable()
export class PlansRepository {
  async findSubscription(db: DbExecutor, userId: string): Promise<PlanSubscriptionRow | null> {
    const [row] = await db
      .select()
      .from(planSubscriptions)
      .where(eq(planSubscriptions.userId, userId))
      .limit(1);
    return row ?? null;
  }

  /** Plano ativo sem vencimento (`manual`), trocando o que houver; recomeça a assinatura. */
  async upsertManualSubscription(
    db: DbExecutor,
    userId: string,
    planId: string,
    billingPeriod: BillingPeriod,
  ): Promise<void> {
    const values = {
      planId,
      billingPeriod,
      pendingBillingPeriod: null,
      status: "active",
      source: "manual",
      currentPeriodEnd: null,
      startedAt: new Date(),
      endsAt: null,
    };
    await db
      .insert(planSubscriptions)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: planSubscriptions.userId, set: values });
  }

  /**
   * Troca o período de cobrança: na hora (`billingPeriod`, assinatura sem cobrança, do ambiente
   * de teste) ou agendada para a próxima renovação (`pendingBillingPeriod`, assinatura paga).
   */
  async setBillingPeriod(
    db: DbExecutor,
    userId: string,
    change: { billingPeriod: BillingPeriod } | { pendingBillingPeriod: BillingPeriod | null },
  ): Promise<void> {
    await db
      .update(planSubscriptions)
      .set("billingPeriod" in change ? { ...change, pendingBillingPeriod: null } : change)
      .where(eq(planSubscriptions.userId, userId));
  }

  async listAssistants(db: DbExecutor, userId: string): Promise<SpecialistId[]> {
    const rows = await db
      .select({ assistant: planAssistants.assistant })
      .from(planAssistants)
      .where(eq(planAssistants.userId, userId))
      .orderBy(asc(planAssistants.createdAt), asc(planAssistants.assistant));
    return rows.map((row) => row.assistant as SpecialistId);
  }

  /** Troca a escolha inteira (na ordem dada: a ordem decide quem vale num plano menor). */
  async replaceAssistants(db: DbExecutor, userId: string, ids: SpecialistId[]): Promise<void> {
    await db.delete(planAssistants).where(eq(planAssistants.userId, userId));
    const now = Date.now();
    if (ids.length > 0) {
      await db.insert(planAssistants).values(
        // Um milissegundo entre cada um para a ordem sobreviver ao `order by created_at`.
        ids.map((assistant, index) => ({ userId, assistant, createdAt: new Date(now + index) })),
      );
    }
  }

  async usage(db: DbExecutor, userId: string, month: string): Promise<Map<PlanCounter, number>> {
    const rows = await db
      .select({ counter: planUsage.counter, used: planUsage.used })
      .from(planUsage)
      .where(and(eq(planUsage.userId, userId), eq(planUsage.month, month)));
    return new Map(rows.map((row) => [row.counter as PlanCounter, row.used]));
  }

  /**
   * Soma 1 ao contador do mês se ainda estiver abaixo do limite, numa instrução só (duas
   * requisições juntas não passam as duas do limite). Devolve o novo total, ou `null` se o
   * limite já tinha sido alcançado.
   */
  async increment(
    db: DbExecutor,
    userId: string,
    month: string,
    counter: PlanCounter,
    limit: number | null,
  ): Promise<number | null> {
    const [row] = await db
      .insert(planUsage)
      .values({ userId, month, counter, used: 1 })
      .onConflictDoUpdate({
        target: [planUsage.userId, planUsage.month, planUsage.counter],
        set: { used: sql`${planUsage.used} + 1` },
        ...(limit === null ? {} : { setWhere: sql`${planUsage.used} < ${limit}` }),
      })
      .returning({ used: planUsage.used });
    return row?.used ?? null;
  }
}
