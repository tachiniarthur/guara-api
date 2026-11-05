import { Module } from "@nestjs/common";
import { BelongingsTotals } from "./belongings-totals.service";
import { BelongingsRepository } from "./belongings.repository";
import { BelongingsScheduler } from "./belongings.scheduler";

/**
 * Bens no worker: os totais, para a foto diária do patrimônio, e a limpeza do antigo job mensal
 * da tabela FIPE (removida em 05/11/2026).
 */
@Module({
  providers: [BelongingsRepository, BelongingsTotals, BelongingsScheduler],
  exports: [BelongingsTotals],
})
export class BelongingsWorkerModule {}
