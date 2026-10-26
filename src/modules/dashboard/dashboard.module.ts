import { Module } from "@nestjs/common";
import { GoalsModule } from "@/modules/goals/goals.module";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { NotificationsModule } from "@/modules/notifications/notifications.module";
import { PriceAlertsModule } from "@/modules/price-alerts/price-alerts.module";
import { DashboardController } from "./dashboard.controller";
import { DashboardService } from "./dashboard.service";

/** Painel (tela inicial). Só lê os services exportados dos outros módulos. */
@Module({
  imports: [InvestmentsModule, GoalsModule, PriceAlertsModule, NotificationsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
