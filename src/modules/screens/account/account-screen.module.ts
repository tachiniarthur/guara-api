import { Module } from "@nestjs/common";
import { AccountsModule } from "@/modules/accounts/accounts.module";
import { ConnectionsModule } from "@/modules/connections/connections.module";
import { InvestorProfileModule } from "@/modules/investor-profile/investor-profile.module";
import { NotificationsModule } from "@/modules/notifications/notifications.module";
import { UsersModule } from "@/modules/users/users.module";
import { AccountScreenController } from "./account-screen.controller";
import { AccountScreenService } from "./account-screen.service";

@Module({
  imports: [
    UsersModule,
    ConnectionsModule,
    AccountsModule,
    InvestorProfileModule,
    NotificationsModule,
  ],
  controllers: [AccountScreenController],
  providers: [AccountScreenService],
})
export class AccountScreenModule {}
