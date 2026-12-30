import { Module } from "@nestjs/common";
import { AiModule } from "@/modules/ai";
import { BelongingsModule } from "@/modules/belongings/belongings.module";
import { InvestorProfileModule } from "@/modules/investor-profile/investor-profile.module";
import { MarketModule } from "@/modules/market/market.module";
import { InvestmentsController } from "./investments.controller";
import { InvestmentsRepository } from "./investments.repository";
import { InvestmentsService } from "./investments.service";
import { InvestmentsAiTools } from "./investments.ai-tools";
import { MovementsService } from "./movements.service";
import { PortfolioLoader } from "./portfolio-loader.service";
import { PositionRegistration } from "./position-registration.service";
import { PositionsService } from "./positions.service";

/** Carteira de investimentos (cadastro manual) no processo HTTP. */
@Module({
  imports: [AiModule, MarketModule, InvestorProfileModule, BelongingsModule],
  controllers: [InvestmentsController],
  providers: [
    InvestmentsAiTools,
    InvestmentsService,
    InvestmentsRepository,
    PortfolioLoader,
    PositionRegistration,
    PositionsService,
    MovementsService,
  ],
  exports: [InvestmentsService],
})
export class InvestmentsModule {}
