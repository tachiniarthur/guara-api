import { Module } from "@nestjs/common";
import { BelongingsTotals } from "./belongings-totals.service";
import { BelongingsFipeController } from "./belongings-fipe.controller";
import { BelongingsController } from "./belongings.controller";
import { BelongingsRepository } from "./belongings.repository";
import { BelongingsService } from "./belongings.service";
import { FipeCache } from "./fipe-cache";
import { FipeService } from "./fipe.service";

/**
 * Bens: imóveis e veículos (valor informado ou pela tabela FIPE). Exporta os totais para o
 * patrimônio total da carteira.
 */
@Module({
  controllers: [BelongingsFipeController, BelongingsController],
  providers: [BelongingsService, BelongingsRepository, BelongingsTotals, FipeCache, FipeService],
  exports: [BelongingsTotals],
})
export class BelongingsModule {}
