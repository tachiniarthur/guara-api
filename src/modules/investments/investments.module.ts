import { Module } from "@nestjs/common";
import { BelongingsModule } from "@/modules/belongings/belongings.module";
import { InvestorProfileModule } from "@/modules/investor-profile/investor-profile.module";
import { MarketModule } from "@/modules/market/market.module";
import { InvestmentsController } from "./investments.controller";
import { InvestmentsRepository } from "./investments.repository";
import { InvestmentsService } from "./investments.service";
import { InvestmentsAiTools } from "./investments.ai-tools";

/** Carteira de investimentos (cadastro manual) no processo HTTP. */
@Module({
  imports: [MarketModule, InvestorProfileModule, BelongingsModule],
  controllers: [InvestmentsController],
  providers: [InvestmentsAiTools, InvestmentsService, InvestmentsRepository],
  exports: [InvestmentsService],
})
export class InvestmentsModule {}
