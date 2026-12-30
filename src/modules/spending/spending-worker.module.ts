import { Module } from "@nestjs/common";
import { SpendingDetectionModule } from "./spending-detection.module";
import { SpendingProcessor } from "./spending.processor";

/** Gastos no worker: o processor da fila `spending`. */
@Module({
  imports: [SpendingDetectionModule],
  providers: [SpendingProcessor],
})
export class SpendingWorkerModule {}
