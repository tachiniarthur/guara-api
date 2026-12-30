import { Injectable } from "@nestjs/common";
import { BelongingsService } from "@/modules/belongings/belongings.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { InvestorProfileService } from "@/modules/investor-profile/investor-profile.service";
import { PriceAlertsService } from "@/modules/price-alerts/price-alerts.service";
import type {
  AllocationProfilesScreenResponse,
  AllocationView,
  DuplicatesScreenResponse,
  EvolutionQuery,
  InvestmentsScreenResponse,
  PerformanceScreenResponse,
  PositionsScreenResponse,
} from "@/shared/schemas";
import { toAllocationProfiles, toAllocationView } from "./allocation-view";
import {
  toDuplicatesScreen,
  toInvestmentsScreen,
  toPositionsScreen,
} from "./investments-screen.mapper";
import { toPerformanceScreen } from "./performance.mapper";

/** Investimentos: a visão geral da carteira e as telas que a detalham. */
@Injectable()
export class InvestmentsScreenService {
  constructor(
    private readonly investments: InvestmentsService,
    private readonly investorProfile: InvestorProfileService,
    private readonly belongings: BelongingsService,
    private readonly priceAlerts: PriceAlertsService,
  ) {}

  async getOverview(userId: string, now = new Date()): Promise<InvestmentsScreenResponse> {
    const [overview, { profile }, belongings, priceAlerts] = await Promise.all([
      this.investments.overview(userId, now),
      this.investorProfile.getCurrent(userId),
      this.belongings.list(userId),
      this.priceAlerts.list(userId, { status: "active" }),
    ]);
    return toInvestmentsScreen(
      { overview, profile, belongings: belongings.data, priceAlerts: priceAlerts.data },
      now,
    );
  }

  async getPerformance(
    userId: string,
    query: EvolutionQuery,
    now = new Date(),
  ): Promise<PerformanceScreenResponse> {
    return toPerformanceScreen(await this.investments.evolution(userId, query, now));
  }

  async listPositions(userId: string, now = new Date()): Promise<PositionsScreenResponse> {
    const query = { groupBy: "class", sortBy: "value", order: "desc" } as const;
    return toPositionsScreen(await this.investments.list(userId, query, now));
  }

  async getAllocation(userId: string, now = new Date()): Promise<AllocationView> {
    const [allocation, positionCount, { profile }] = await Promise.all([
      this.investments.allocation(userId, now),
      this.investments.countPositions(userId),
      this.investorProfile.getCurrent(userId),
    ]);
    return toAllocationView(allocation, profile, positionCount);
  }

  async compareProfiles(
    userId: string,
    now = new Date(),
  ): Promise<AllocationProfilesScreenResponse> {
    const [allocation, { profile }] = await Promise.all([
      this.investments.allocation(userId, now),
      this.investorProfile.getCurrent(userId),
    ]);
    return toAllocationProfiles(allocation, this.investorProfile.getQuestionnaire(), profile);
  }

  async listDuplicates(userId: string, now = new Date()): Promise<DuplicatesScreenResponse> {
    return toDuplicatesScreen(await this.investments.duplicates(userId, now));
  }
}
