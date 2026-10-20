import { Injectable } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { investorProfileAssessments } = schema;

export type AssessmentRow = typeof investorProfileAssessments.$inferSelect;
export type NewAssessment = Omit<
  typeof investorProfileAssessments.$inferInsert,
  "id" | "createdAt"
>;

/** SQL do perfil de investidor. Só insere e lê: o histórico nunca é alterado. */
@Injectable()
export class InvestorProfileRepository {
  async insert(db: DbExecutor, assessment: NewAssessment): Promise<AssessmentRow> {
    const [row] = await db.insert(investorProfileAssessments).values(assessment).returning();
    return row!;
  }

  /** O envio mais recente do usuário (o perfil atual). */
  async findLatest(db: DbExecutor, userId: string): Promise<AssessmentRow | null> {
    const [row] = await db
      .select()
      .from(investorProfileAssessments)
      .where(eq(investorProfileAssessments.userId, userId))
      .orderBy(desc(investorProfileAssessments.createdAt), desc(investorProfileAssessments.id))
      .limit(1);
    return row ?? null;
  }
}
