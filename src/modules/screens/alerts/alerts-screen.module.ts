import { Module } from "@nestjs/common";
import { BudgetsModule } from "@/modules/budgets/budgets.module";
import { MarketModule } from "@/modules/market/market.module";
import { NotificationsModule } from "@/modules/notifications/notifications.module";
import { PriceAlertsModule } from "@/modules/price-alerts/price-alerts.module";
import { AlertsScreenController } from "./alerts-screen.controller";
import { AlertsScreenService } from "./alerts-screen.service";

@Module({
  imports: [BudgetsModule, PriceAlertsModule, NotificationsModule, MarketModule],
  controllers: [AlertsScreenController],
  providers: [AlertsScreenService],
})
export class AlertsScreenModule {}
