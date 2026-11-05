import { Module } from "@nestjs/common";
import { InvestorProfileModule } from "@/modules/investor-profile/investor-profile.module";
import { MarketModule } from "@/modules/market/market.module";
import { SimulationsModule } from "@/modules/simulations/simulations.module";
import { DevSeedModule } from "@/modules/transactions/dev-seed/dev-seed.module";
import { DemoDataController } from "./demo-data.controller";
import { DemoDataService } from "./demo-data.service";

/** Dados de exemplo por rota, só no ambiente de teste (`ALLOW_DEMO_DATA`). */
@Module({
  imports: [DevSeedModule, MarketModule, SimulationsModule, InvestorProfileModule],
  controllers: [DemoDataController],
  providers: [DemoDataService],
})
export class DemoDataModule {}
