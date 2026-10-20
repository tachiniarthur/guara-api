import { Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { onboardingSteps } = schema;

export type OnboardingStepRow = typeof onboardingSteps.$inferSelect;

/** SQL das etapas do onboarding. Recebe o executor do `withUser()` e filtra por `userId`. */
@Injectable()
export class OnboardingRepository {
  listSteps(db: DbExecutor, userId: string): Promise<OnboardingStepRow[]> {
    return db.select().from(onboardingSteps).where(eq(onboardingSteps.userId, userId));
  }

  async findStep(db: DbExecutor, userId: string, step: string): Promise<OnboardingStepRow | null> {
    const [row] = await db
      .select()
      .from(onboardingSteps)
      .where(and(eq(onboardingSteps.userId, userId), eq(onboardingSteps.step, step)))
      .limit(1);
    return row ?? null;
  }

  async upsertStep(db: DbExecutor, userId: string, step: string, status: string): Promise<void> {
    await db
      .insert(onboardingSteps)
      .values({ userId, step, status })
      .onConflictDoUpdate({
        target: [onboardingSteps.userId, onboardingSteps.step],
        set: { status },
      });
  }
}
