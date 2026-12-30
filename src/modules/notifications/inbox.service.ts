import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { AppException } from "@/common/errors";
import { decodeCursor, toCursorPage } from "@/common/http";
import { AppConfig } from "@/config";
import { Database } from "@/infra/database";
import { monthRangeInSaoPaulo } from "@/shared/dates";
import type { NotificationType } from "@/shared/notifications";
import type {
  Notification,
  NotificationListQuery,
  NotificationListResponse,
  TestNotificationResponse,
  UnreadCountResponse,
} from "@/shared/schemas";
import { InboxRepository, type NotificationRow } from "./inbox.repository";
import { Notifier } from "./notifier.service";

const cursorSchema = z.object({ createdAt: z.iso.datetime(), id: z.uuid() });

function toNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    type: row.type as Notification["type"],
    title: row.title,
    body: row.body,
    data: row.data,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Inbox do usuário: listar, contar não lidas, marcar como lida. */
@Injectable()
export class InboxService {
  constructor(
    private readonly database: Database,
    private readonly inbox: InboxRepository,
    private readonly notifier: Notifier,
    private readonly config: AppConfig,
  ) {}

  /** Página da inbox. `types`: só esses tipos de aviso. */
  list(
    userId: string,
    query: NotificationListQuery & { types?: NotificationType[] },
  ): Promise<NotificationListResponse> {
    const after = query.cursor ? decodeCursor(query.cursor, cursorSchema) : undefined;
    return this.database.withUser(userId, async (tx) => {
      const rows = await this.inbox.list(tx, userId, {
        limit: query.limit,
        unread: query.unread,
        types: query.types,
        after: after && { createdAt: new Date(after.createdAt), id: after.id },
      });
      return toCursorPage(
        rows,
        query.limit,
        (row) => ({ createdAt: row.createdAt.toISOString(), id: row.id }),
        toNotification,
      );
    });
  }

  unreadCount(userId: string): Promise<UnreadCountResponse> {
    return this.database.withUser(userId, async (tx) => ({
      count: await this.inbox.countUnread(tx, userId),
    }));
  }

  /** Avisos criados no mês de `date` (São Paulo), por tipo. */
  async countByTypeInMonth(
    userId: string,
    date: Date,
  ): Promise<Partial<Record<NotificationType, number>>> {
    const { start, end } = monthRangeInSaoPaulo(date);
    const rows = await this.database.withUser(userId, (tx) =>
      this.inbox.countByType(tx, userId, { from: start, until: end }),
    );
    return Object.fromEntries(rows.map(({ type, count }) => [type, count]));
  }

  markRead(userId: string, id: string): Promise<void> {
    return this.database.withUser(userId, async (tx) => {
      if (!(await this.inbox.markRead(tx, userId, id))) {
        throw AppException.notFound("Notificação não encontrada.");
      }
    });
  }

  async markAllRead(userId: string): Promise<void> {
    await this.database.withUser(userId, (tx) => this.inbox.markAllRead(tx, userId));
  }

  /** Push de teste para os aparelhos do usuário. Fora de produção. */
  sendTest(userId: string): Promise<TestNotificationResponse> {
    if (this.config.isProduction) throw AppException.notFound();
    return this.database.withUser(userId, async (tx) => {
      const { id } = await this.notifier.notify(tx, userId, { type: "test", data: {} });
      return { id };
    });
  }
}
