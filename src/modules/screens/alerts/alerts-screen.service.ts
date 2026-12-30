import { Injectable } from "@nestjs/common";
import { AppException, ErrorCode } from "@/common/errors";
import { BudgetsService } from "@/modules/budgets/budgets.service";
import { MarketService } from "@/modules/market/market.service";
import { InboxService } from "@/modules/notifications/inbox.service";
import { PriceAlertsService } from "@/modules/price-alerts/price-alerts.service";
import type {
  AlertsScreenResponse,
  HistoryResponse,
  PriceAlert,
  PriceAlertScreenResponse,
  PriceAlertsScreenResponse,
} from "@/shared/schemas";
import {
  ALERT_NOTIFICATION_TYPES,
  toAlertsScreen,
  toPriceAlertsScreen,
} from "./alerts-screen.mapper";
import { toPriceAlertScreen } from "./price-alert-screen.mapper";

/** Avisos no histórico da tela. */
const HISTORY_NOTIFICATIONS = 20;

/** Fonte de preços fora do ar ou ativo que saiu do catálogo (já registrados por quem falhou). */
const OPTIONAL_HISTORY_ERRORS: ReadonlySet<ErrorCode> = new Set([
  ErrorCode.UPSTREAM_UNAVAILABLE,
  ErrorCode.NOT_FOUND,
]);

/** Alertas: tetos, alertas de preço (lista e página de um) e os avisos já dados. */
@Injectable()
export class AlertsScreenService {
  constructor(
    private readonly budgets: BudgetsService,
    private readonly priceAlerts: PriceAlertsService,
    private readonly inbox: InboxService,
    private readonly market: MarketService,
  ) {}

  async getOverview(userId: string, now = new Date()): Promise<AlertsScreenResponse> {
    const [budgets, alerts, notifications] = await Promise.all([
      this.budgets.summary(userId, undefined, now),
      this.priceAlerts.list(userId, { status: "active" }),
      this.inbox.list(userId, {
        limit: HISTORY_NOTIFICATIONS,
        types: ALERT_NOTIFICATION_TYPES,
      }),
    ]);
    return toAlertsScreen(
      { budgets, activeAlerts: alerts.data, notifications: notifications.data },
      now,
    );
  }

  async listPriceAlerts(userId: string): Promise<PriceAlertsScreenResponse> {
    const { data } = await this.priceAlerts.list(userId, { status: "active" });
    return toPriceAlertsScreen(data);
  }

  async getPriceAlert(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<PriceAlertScreenResponse> {
    const alert = await this.priceAlerts.get(userId, id);
    return toPriceAlertScreen(alert, await this.historyOf(userId, alert, now), now);
  }

  /** O histórico é um complemento: sem ele, a página mostra só o preço de agora. */
  private async historyOf(
    userId: string,
    alert: PriceAlert,
    now: Date,
  ): Promise<HistoryResponse | null> {
    // Só há histórico diário dos ativos da B3.
    if (alert.micCode !== null) return null;
    try {
      return await this.market.getHistory(userId, alert.symbol, "1mo", now);
    } catch (error) {
      if (error instanceof AppException && OPTIONAL_HISTORY_ERRORS.has(error.code)) return null;
      throw error;
    }
  }
}
