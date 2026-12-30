import { Injectable } from "@nestjs/common";
import { AccountsReadService } from "@/modules/accounts/accounts-read.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { SubscriptionsService } from "@/modules/subscriptions/subscriptions.service";
import { categoryNames } from "@/shared/categories";
import { addMonthsToDayKey, monthKeyInSaoPaulo } from "@/shared/dates";
import type {
  SubscriptionCalendarScreenResponse,
  SubscriptionDetailScreenResponse,
  SubscriptionsScreenResponse,
} from "@/shared/schemas";
import { monthsFrom } from "./subscription-calendar";
import { toSubscriptionDetailScreen } from "./subscription-detail.mapper";
import type { SubscriptionLabelSources } from "./subscription-labels";
import { toSubscriptionCalendarScreen, toSubscriptionsScreen } from "./subscriptions-screen.mapper";

/** Meses de cobranças no detalhe, contando o atual. */
const HISTORY_MONTHS = 6;

/** Assinaturas ativas, o calendário de cobranças e o detalhe de uma. */
@Injectable()
export class SubscriptionsScreenService {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly accounts: AccountsReadService,
    private readonly categories: CategoriesService,
  ) {}

  async getOverview(userId: string, now = new Date()): Promise<SubscriptionsScreenResponse> {
    const [active, labelSources] = await Promise.all([
      this.subscriptions.list(userId, { status: "active" }, now),
      this.labelSources(userId),
    ]);
    return toSubscriptionsScreen(active, labelSources, now);
  }

  async getCalendar(userId: string, now = new Date()): Promise<SubscriptionCalendarScreenResponse> {
    return toSubscriptionCalendarScreen(
      await this.subscriptions.list(userId, { status: "active" }, now),
      now,
    );
  }

  async getDetail(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<SubscriptionDetailScreenResponse> {
    const firstDay = addMonthsToDayKey(`${monthKeyInSaoPaulo(now)}-01`, 1 - HISTORY_MONTHS);
    const [{ subscription, charges, chargesFrom }, active, labelSources] = await Promise.all([
      this.subscriptions.getWithCharges(userId, id, firstDay, now),
      this.subscriptions.list(userId, { status: "active" }, now),
      this.labelSources(userId),
    ]);
    const months = monthsFrom(firstDay.slice(0, 7), HISTORY_MONTHS).filter(
      (month) => month >= chargesFrom.slice(0, 7),
    );
    return toSubscriptionDetailScreen(
      { ...labelSources, subscription, charges, months, active },
      now,
    );
  }

  private async labelSources(userId: string): Promise<SubscriptionLabelSources> {
    const [accounts, categories] = await Promise.all([
      this.accounts.list(userId),
      this.categories.list(userId),
    ]);
    return { accounts: accounts.data, categories: categoryNames(categories.data) };
  }
}
