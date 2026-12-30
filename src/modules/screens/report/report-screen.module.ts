import { Module } from "@nestjs/common";
import { AccountsHttpModule } from "@/modules/accounts/accounts-http.module";
import { AnomaliesModule } from "@/modules/anomalies/anomalies.module";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { TransactionsHttpModule } from "@/modules/transactions/transactions-http.module";
import { ReportScreenController } from "./report-screen.controller";
import { ReportScreenService } from "./report-screen.service";

@Module({
  imports: [
    InsightsModule,
    TransactionsHttpModule,
    AccountsHttpModule,
    CategoriesModule,
    AnomaliesModule,
  ],
  controllers: [ReportScreenController],
  providers: [ReportScreenService],
})
export class ReportScreenModule {}
