import { Module } from "@nestjs/common";
import { BelongingsTotals } from "./belongings-totals.service";
import { BelongingsController } from "./belongings.controller";
import { BelongingsRepository } from "./belongings.repository";
import { BelongingsService } from "./belongings.service";

/**
 * Bens: imóveis e veículos, pelo valor que a pessoa informa. Exporta os totais para o
 * patrimônio total (Investimentos).
 */
@Module({
  controllers: [BelongingsController],
  providers: [BelongingsService, BelongingsRepository, BelongingsTotals],
  exports: [BelongingsTotals],
})
export class BelongingsModule {}
