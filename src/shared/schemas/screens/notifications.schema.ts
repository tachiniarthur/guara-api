import { z } from "zod";
import { cursorPaginationQuerySchema } from "../pagination.schema";
import { notificationTypeSchema } from "../notifications.schema";
import { labeledValueSchema } from "./formatted.schema";

export const NOTIFICATION_TOPICS = ["spending", "investments", "account"] as const;
export const notificationTopicSchema = z.enum(NOTIFICATION_TOPICS);
export type NotificationTopic = z.output<typeof notificationTopicSchema>;

/** `GET /v1/screens/notifications`: o que fica ao lado da lista de avisos. */
export const notificationsScreenResponseSchema = z.object({
  unreadCount: z.number().int(),
  unreadLabel: z.string().describe('"3 novas"'),
  channels: z.array(labeledValueSchema).describe("Por onde chega cada tipo de aviso"),
  month: z.object({
    subtitle: z.string().describe('"Avisos enviados em setembro"'),
    items: z.array(labeledValueSchema).describe("Quantos de cada tipo; vazio sem avisos no mês"),
  }),
});
export type NotificationsScreenResponse = z.output<typeof notificationsScreenResponseSchema>;

/** Query de `GET /v1/screens/notifications/items`. */
export const notificationItemsQuerySchema = cursorPaginationQuerySchema.extend({
  topic: notificationTopicSchema.optional().describe("Sem ele, todos os assuntos"),
});
export type NotificationItemsQuery = z.output<typeof notificationItemsQuerySchema>;

const notificationItemSchema = z.object({
  id: z.uuid(),
  type: notificationTypeSchema,
  title: z.string(),
  text: z.string(),
  meta: z.string().describe('"Lobo Guará · Gastos · Hoje, 02:15"'),
  isUnread: z.boolean(),
  target: z
    .object({
      kind: z.enum(["transaction", "budget", "price_alert", "report_export", "banks"]),
      id: z.uuid().nullable(),
      label: z.string().describe('O botão: "Revisar", "Ver"'),
    })
    .nullable()
    .describe("O que o aviso abre; null se não há o que abrir"),
});
export type NotificationItem = z.output<typeof notificationItemSchema>;

export const notificationItemsResponseSchema = z.object({
  items: z.array(notificationItemSchema),
  nextCursor: z.string().nullable(),
});
export type NotificationItemsResponse = z.output<typeof notificationItemsResponseSchema>;
