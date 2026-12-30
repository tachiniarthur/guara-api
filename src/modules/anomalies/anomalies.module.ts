import { Module } from "@nestjs/common";
import { AiModule } from "@/modules/ai";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { AnomaliesController } from "./anomalies.controller";
import { AnomaliesRepository } from "./anomalies.repository";
import { AnomaliesService } from "./anomalies.service";
import { AnomaliesAiTools } from "./anomalies.ai-tools";

/** Compras fora do padrão (E09) pela API. Exporta o `AnomaliesService`. */
@Module({
  imports: [AiModule, TransactionsModule],
  controllers: [AnomaliesController],
  providers: [AnomaliesAiTools, AnomaliesService, AnomaliesRepository],
  exports: [AnomaliesService],
})
export class AnomaliesModule {}
