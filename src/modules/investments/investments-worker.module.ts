import { Module } from "@nestjs/common";
import { BelongingsWorkerModule } from "@/modules/belongings/belongings-worker.module";
import { MarketWorkerModule } from "@/modules/market/market-worker.module";
import { InvestmentsRepository } from "./investments.repository";
import { PortfolioSnapshotService } from "./portfolio-snapshot.service";
import { PortfolioProcessor } from "./portfolio.processor";
import { PortfolioScheduler } from "./portfolio.scheduler";

/** Carteira no worker: foto diária do patrimônio e tickers das posições no `refresh-quotes`. */
@Module({
  imports: [MarketWorkerModule, BelongingsWorkerModule],
  providers: [
    InvestmentsRepository,
    PortfolioSnapshotService,
    PortfolioProcessor,
    PortfolioScheduler,
  ],
})
export class InvestmentsWorkerModule {}
