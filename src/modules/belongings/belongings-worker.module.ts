import { Module } from "@nestjs/common";
import { BelongingsTotals } from "./belongings-totals.service";
import { BelongingsProcessor } from "./belongings.processor";
import { BelongingsRepository } from "./belongings.repository";
import { BelongingsScheduler } from "./belongings.scheduler";
import { FipeCache } from "./fipe-cache";
import { FipeRefreshService } from "./fipe-refresh.service";
import { FipeService } from "./fipe.service";

/**
 * Bens no worker: os totais, para a foto diária do patrimônio, e o job mensal que atualiza o
 * valor dos veículos pela tabela FIPE.
 */
@Module({
  providers: [
    BelongingsRepository,
    BelongingsTotals,
    FipeCache,
    FipeService,
    FipeRefreshService,
    BelongingsProcessor,
    BelongingsScheduler,
  ],
  exports: [BelongingsTotals],
})
export class BelongingsWorkerModule {}
