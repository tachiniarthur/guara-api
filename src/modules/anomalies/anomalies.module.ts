import { Module } from "@nestjs/common";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { AnomaliesController } from "./anomalies.controller";
import { AnomaliesRepository } from "./anomalies.repository";
import { AnomaliesService } from "./anomalies.service";

/** Compras fora do padrão (E09) pela API. Exporta o `AnomaliesService`. */
@Module({
  imports: [TransactionsModule],
  controllers: [AnomaliesController],
  providers: [AnomaliesService, AnomaliesRepository],
  exports: [AnomaliesService],
})
export class AnomaliesModule {}
