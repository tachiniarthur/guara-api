import { Module } from "@nestjs/common";
import { ReportsService } from "./reports.service";

/** Relatórios e exportação. Exporta o `ReportsService` (contrato C3 para a exclusão de conta). */
@Module({
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
