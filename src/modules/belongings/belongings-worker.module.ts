import { Module } from "@nestjs/common";
import { BelongingsTotals } from "./belongings-totals.service";
import { BelongingsRepository } from "./belongings.repository";

/** Bens no worker: só os totais, para a foto diária do patrimônio. */
@Module({
  providers: [BelongingsRepository, BelongingsTotals],
  exports: [BelongingsTotals],
})
export class BelongingsWorkerModule {}
