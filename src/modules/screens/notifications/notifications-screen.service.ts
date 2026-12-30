import { Injectable } from "@nestjs/common";
import { InboxService } from "@/modules/notifications/inbox.service";
import { NotificationsService } from "@/modules/notifications/notifications.service";
import type {
  NotificationItemsQuery,
  NotificationItemsResponse,
  NotificationsScreenResponse,
} from "@/shared/schemas";
import {
  notificationTypesOf,
  toNotificationItem,
  toNotificationsScreen,
} from "./notifications-screen.mapper";

/** Notificações: os avisos já dados e por onde eles chegam. */
@Injectable()
export class NotificationsScreenService {
  constructor(
    private readonly inbox: InboxService,
    private readonly notifications: NotificationsService,
  ) {}

  async getSummary(userId: string, now = new Date()): Promise<NotificationsScreenResponse> {
    const [unread, settings, monthCounts] = await Promise.all([
      this.inbox.unreadCount(userId),
      this.notifications.getSettings(userId),
      this.inbox.countByTypeInMonth(userId, now),
    ]);
    return toNotificationsScreen({ unreadCount: unread.count, settings, monthCounts }, now);
  }

  async listItems(
    userId: string,
    { topic, cursor, limit }: NotificationItemsQuery,
    now = new Date(),
  ): Promise<NotificationItemsResponse> {
    const types = topic && notificationTypesOf(topic);
    const page = await this.inbox.list(userId, { cursor, limit, types });
    return {
      items: page.data.map((notification) => toNotificationItem(notification, now)),
      nextCursor: page.nextCursor,
    };
  }
}
