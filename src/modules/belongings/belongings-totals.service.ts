import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import type { BelongingTotals } from "@/shared/schemas";
import { BelongingsRepository } from "./belongings.repository";

/**
 * Totais dos bens no executor de quem chama (`withUser()` no HTTP, `ServiceDatabase` no worker).
 * Separado do `BelongingsService` para o worker usar sem o `Database` do HTTP.
 */
@Injectable()
export class BelongingsTotals {
  constructor(private readonly repository: BelongingsRepository) {}

  async of(db: DbExecutor, userId: string): Promise<BelongingTotals> {
    const totals = await this.repository.totals(db, userId);
    return { ...totals, netCents: totals.valueCents - totals.debtCents };
  }
}
