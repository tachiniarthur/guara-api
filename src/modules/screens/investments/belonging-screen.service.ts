import { Injectable } from "@nestjs/common";
import { BelongingsService } from "@/modules/belongings/belongings.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import type {
  BelongingPreviewQuery,
  BelongingPreviewResponse,
  BelongingScreenResponse,
} from "@/shared/schemas";
import { toBelongingPreview, toBelongingScreen } from "./belonging-screen.mapper";

/** Imóveis e veículos, sempre comparados ao patrimônio total. */
@Injectable()
export class BelongingScreenService {
  constructor(
    private readonly belongings: BelongingsService,
    private readonly investments: InvestmentsService,
  ) {}

  async getBelonging(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<BelongingScreenResponse> {
    const [belonging, { totalNetWorthCents }] = await Promise.all([
      this.belongings.get(userId, id),
      this.investments.summary(userId, now),
    ]);
    return toBelongingScreen(belonging, totalNetWorthCents);
  }

  async preview(
    userId: string,
    query: BelongingPreviewQuery,
    now = new Date(),
  ): Promise<BelongingPreviewResponse> {
    const { totalNetWorthCents } = await this.investments.summary(userId, now);
    return toBelongingPreview(query, totalNetWorthCents);
  }
}
