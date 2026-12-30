import { Injectable } from "@nestjs/common";
import { PlanLimitsService } from "@/common/plans";
import { Database } from "@/infra/database";
import { ConnectionsService } from "@/modules/connections/connections.service";
import type { PlansScreenResponse } from "@/shared/schemas";
import { toPlansScreen } from "./plans-screen.mapper";

/** Planos: os que estão à venda e, para quem tem um, o uso e a cobrança. */
@Injectable()
export class PlansScreenService {
  constructor(
    private readonly database: Database,
    private readonly plans: PlanLimitsService,
    private readonly connections: ConnectionsService,
  ) {}

  async getPlans(userId: string, now = new Date()): Promise<PlansScreenResponse> {
    const [subscription, usage, connections] = await Promise.all([
      this.plans.current(userId, now),
      this.plans.usage(userId, now),
      this.database.withUser(userId, (tx) => this.connections.list(tx, userId)),
    ]);
    return toPlansScreen(
      { subscription, usedBanks: connections.length, usedQuestions: usage.ai_questions },
      now,
    );
  }
}
