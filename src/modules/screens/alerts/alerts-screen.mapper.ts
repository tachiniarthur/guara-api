import { countLabel, relativeInstantLabel } from "@/shared/format";
import type { NotificationType } from "@/shared/notifications/templates";
import type {
  AlertsScreenResponse,
  BudgetSummaryResponse,
  Notification,
  PriceAlert,
  PriceAlertsScreenResponse,
} from "@/shared/schemas";
import { isCategoryBudget, toBudgetProgress } from "../budgets/budget-progress";
import { toPriceAlertRow } from "./price-alert-row";

/** Notificações que são avisos de gasto ou de preço. */
const ALERT_NOTIFICATION_TYPES: ReadonlySet<NotificationType> = new Set([
  "price_alert_triggered",
  "budget_threshold_reached",
  "budget_exceeded",
  "unusual_transaction",
]);

export interface AlertsScreenSources {
  budgets: BudgetSummaryResponse;
  activeAlerts: PriceAlert[];
  notifications: Notification[];
}

export function toAlertsScreen(
  { budgets, activeAlerts, notifications }: AlertsScreenSources,
  now: Date,
): AlertsScreenResponse {
  const categoryBudgets = budgets.items.filter(isCategoryBudget);
  const budgetCount = categoryBudgets.length;
  const alertCount = activeAlerts.length;
  return {
    shortCaption:
      `${countLabel(budgetCount, "teto", "tetos")} e ` +
      countLabel(alertCount, "alerta de preço", "alertas de preço"),
    caption:
      `${countLabel(budgetCount, "teto de gasto", "tetos de gasto")} e ` +
      countLabel(alertCount, "alerta de preço ativo", "alertas de preço ativos"),
    budgets: categoryBudgets.map(toBudgetProgress),
    priceAlerts: activeAlerts.map(toPriceAlertRow),
    history: notifications
      .filter(({ type }) => ALERT_NOTIFICATION_TYPES.has(type))
      .map(({ id, title, createdAt }) => ({
        id,
        text: title,
        whenLabel: relativeInstantLabel(createdAt, now),
      })),
  };
}

export function toPriceAlertsScreen(activeAlerts: PriceAlert[]): PriceAlertsScreenResponse {
  return {
    countLabel: countLabel(activeAlerts.length, "alerta ativo", "alertas ativos"),
    items: activeAlerts.map(toPriceAlertRow),
  };
}
