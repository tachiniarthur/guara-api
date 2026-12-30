import { Module } from "@nestjs/common";
import { BelongingsModule } from "@/modules/belongings/belongings.module";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { InvestorProfileModule } from "@/modules/investor-profile/investor-profile.module";
import { MarketModule } from "@/modules/market/market.module";
import { PriceAlertsModule } from "@/modules/price-alerts/price-alerts.module";
import { BelongingScreenController } from "./belonging-screen.controller";
import { BelongingScreenService } from "./belonging-screen.service";
import { InvestmentsScreenController } from "./investments-screen.controller";
import { InvestmentsScreenService } from "./investments-screen.service";
import { PositionScreenController } from "./position-screen.controller";
import { PositionScreenService } from "./position-screen.service";

@Module({
  imports: [
    InvestmentsModule,
    InvestorProfileModule,
    BelongingsModule,
    MarketModule,
    PriceAlertsModule,
  ],
  controllers: [InvestmentsScreenController, PositionScreenController, BelongingScreenController],
  providers: [InvestmentsScreenService, PositionScreenService, BelongingScreenService],
})
export class InvestmentsScreenModule {}
