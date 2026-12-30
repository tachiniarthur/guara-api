import { Module } from "@nestjs/common";
import { NotificationsModule } from "@/modules/notifications/notifications.module";
import { NotificationsScreenController } from "./notifications-screen.controller";
import { NotificationsScreenService } from "./notifications-screen.service";

@Module({
  imports: [NotificationsModule],
  controllers: [NotificationsScreenController],
  providers: [NotificationsScreenService],
})
export class NotificationsScreenModule {}
