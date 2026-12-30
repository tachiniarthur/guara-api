import { Injectable } from "@nestjs/common";
import { and, desc, eq } from "drizzle-orm";
import { type DbExecutor, lockUserResource, schema } from "@/infra/database";

const { simulations } = schema;

export type SimulationRow = typeof simulations.$inferSelect;
export interface NewSimulation {
  kind: string;
  name: string;
  input: unknown;
  assumptions: unknown;
}

/** SQL das simulações salvas. Todo método recebe o executor do `withUser()` e filtra por `userId`. */
@Injectable()
export class SimulationsRepository {
  list(db: DbExecutor, userId: string): Promise<SimulationRow[]> {
    return db
      .select()
      .from(simulations)
      .where(eq(simulations.userId, userId))
      .orderBy(desc(simulations.createdAt), desc(simulations.id));
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<SimulationRow | null> {
    const [row] = await db
      .select()
      .from(simulations)
      .where(and(eq(simulations.userId, userId), eq(simulations.id, id)));
    return row ?? null;
  }

  /** Serializa os salvamentos do mesmo usuário (o teto é conferido por contagem). */
  lockUserSimulations(db: DbExecutor, userId: string): Promise<void> {
    return lockUserResource(db, "simulations", userId);
  }

  countForUser(db: DbExecutor, userId: string): Promise<number> {
    return db.$count(simulations, eq(simulations.userId, userId));
  }

  async insert(db: DbExecutor, userId: string, values: NewSimulation): Promise<SimulationRow> {
    const [row] = await db
      .insert(simulations)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async rename(
    db: DbExecutor,
    userId: string,
    id: string,
    name: string,
  ): Promise<SimulationRow | null> {
    const [row] = await db
      .update(simulations)
      .set({ name })
      .where(and(eq(simulations.userId, userId), eq(simulations.id, id)))
      .returning();
    return row ?? null;
  }

  async remove(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(simulations)
      .where(and(eq(simulations.userId, userId), eq(simulations.id, id)))
      .returning({ id: simulations.id });
    return rows.length > 0;
  }
}
