import { Module } from "@nestjs/common";
import { AccountsHttpModule } from "@/modules/accounts/accounts-http.module";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { SubscriptionsModule } from "@/modules/subscriptions/subscriptions.module";
import { SubscriptionsScreenController } from "./subscriptions-screen.controller";
import { SubscriptionsScreenService } from "./subscriptions-screen.service";

@Module({
  imports: [SubscriptionsModule, AccountsHttpModule, CategoriesModule],
  controllers: [SubscriptionsScreenController],
  providers: [SubscriptionsScreenService],
})
export class SubscriptionsScreenModule {}
