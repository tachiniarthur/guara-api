import { Injectable } from "@nestjs/common";
import type { BillingPeriod, PlanId } from "@/shared/plans";
import { PlansRepository } from "./plans.repository";
import { Database } from "@/infra/database";

/**
 * Ponto de integração da cobrança. Hoje só existe a assinatura manual do ambiente de teste
 * (`ALLOW_PLAN_SELF_SERVICE`): ativa na hora, sem cobrar. A loja (App Store / Google Play) ou um
 * gateway entram como outra implementação desta interface, sem mexer nos fronts nem nos limites.
 */
export interface BillingGateway {
  /** Começa (ou troca) a assinatura do plano no período escolhido. */
  subscribe(userId: string, planId: PlanId, period: BillingPeriod): Promise<void>;
  /**
   * Troca entre mensal e anual. Com cobrança, a troca vale na próxima renovação (o período em
   * curso já foi pago); sem cobrança, na hora.
   */
  changeBillingPeriod(userId: string, period: BillingPeriod): Promise<void>;
}

export const BILLING_GATEWAY = Symbol("BillingGateway");

/** Assinatura sem cobrança (ambiente de teste): tudo vale na hora. */
@Injectable()
export class ManualBillingGateway implements BillingGateway {
  constructor(
    private readonly database: Database,
    private readonly repository: PlansRepository,
  ) {}

  subscribe(userId: string, planId: PlanId, period: BillingPeriod): Promise<void> {
    return this.database.withUser(userId, (tx) =>
      this.repository.upsertManualSubscription(tx, userId, planId, period),
    );
  }

  changeBillingPeriod(userId: string, period: BillingPeriod): Promise<void> {
    return this.database.withUser(userId, (tx) =>
      this.repository.setBillingPeriod(tx, userId, { billingPeriod: period }),
    );
  }
}
