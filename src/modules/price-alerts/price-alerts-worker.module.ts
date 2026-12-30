import { Module } from "@nestjs/common";
import { MarketWorkerModule } from "@/modules/market/market-worker.module";
import { NotifierModule } from "@/modules/notifications/notifier.module";
import { PriceAlertsChecker } from "./price-alerts.checker";
import { PriceAlertsRepository } from "./price-alerts.repository";

/** Alertas no worker: tickers no `refresh-quotes` e disparo depois de cada atualização. */
@Module({
  imports: [MarketWorkerModule, NotifierModule],
  providers: [PriceAlertsRepository, PriceAlertsChecker],
})
export class PriceAlertsWorkerModule {}
