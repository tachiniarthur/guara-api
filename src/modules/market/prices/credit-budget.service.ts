import { Injectable, Logger } from "@nestjs/common";
import { AppConfig } from "@/config";
import { ServiceDatabase } from "@/infra/database";
import { type CreditPeriod, PricesRepository } from "./prices.repository";

/** Provedores com cota de créditos controlada aqui. */
export type CreditedProvider = "twelve_data";

export interface CreditLimits {
  perMinute: number;
  perDay: number;
}

/** Início da janela em UTC: o minuto cheio ou a meia-noite. */
export function periodStart(period: CreditPeriod, now: Date): Date {
  const start = new Date(now);
  if (period === "minute") start.setUTCSeconds(0, 0);
  else start.setUTCHours(0, 0, 0, 0);
  return start;
}

/** Tetos usados: a fração configurada da cota (no mínimo 1 crédito por janela). */
export function budgetLimits(quota: CreditLimits, ratio: number): CreditLimits {
  return {
    perMinute: Math.max(1, Math.floor(quota.perMinute * ratio)),
    perDay: Math.max(1, Math.floor(quota.perDay * ratio)),
  };
}

class OverBudget extends Error {}

/**
 * Orçamento de créditos por provedor, em janelas de minuto e de dia (UTC; a Twelve Data não diz
 * em que fuso a cota diária reinicia, então o dia UTC é a aposta conservadora). A contagem fica
 * no banco (`provider_credit_usage`): API e worker dividem a mesma cota e um reinício não zera o
 * que já foi gasto. Reserva antes de chamar; sem crédito, a chamada não sai.
 */
@Injectable()
export class CreditBudgetService {
  private readonly logger = new Logger(CreditBudgetService.name);
  private readonly limitsByProvider: Record<CreditedProvider, CreditLimits>;

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: PricesRepository,
    config: AppConfig,
  ) {
    this.limitsByProvider = {
      twelve_data: budgetLimits(
        {
          perMinute: config.get("TWELVE_DATA_CREDITS_PER_MINUTE"),
          perDay: config.get("TWELVE_DATA_CREDITS_PER_DAY"),
        },
        config.get("TWELVE_DATA_BUDGET_RATIO"),
      ),
    };
  }

  limits(provider: CreditedProvider): CreditLimits {
    return this.limitsByProvider[provider];
  }

  /**
   * Reserva `credits` no minuto e no dia, juntos (se um dos dois não tiver espaço, nenhum muda).
   * `false` = acima do teto: não chame o provedor. Busca de fundo (`background`) usa até metade do
   * minuto, para sobrar crédito a quem está com a tela aberta.
   */
  async reserve(
    provider: CreditedProvider,
    credits: number,
    now = new Date(),
    { background = false }: { background?: boolean } = {},
  ): Promise<boolean> {
    const { perMinute, perDay } = this.limits(provider);
    try {
      await this.serviceDb.db.transaction(async (tx) => {
        const minute = await this.repository.reserveCredits(
          tx,
          { provider, period: "minute", periodStart: periodStart("minute", now) },
          credits,
          background ? Math.ceil(perMinute / 2) : perMinute,
        );
        if (!minute) throw new OverBudget();
        const day = await this.repository.reserveCredits(
          tx,
          { provider, period: "day", periodStart: periodStart("day", now) },
          credits,
          perDay,
        );
        if (!day) throw new OverBudget();
      });
      return true;
    } catch (error) {
      if (!(error instanceof OverBudget)) throw error;
      this.logger.warn({ provider, credits }, "orçamento de créditos esgotado; chamada recusada");
      return false;
    }
  }

  /** A fonte respondeu 429: o minuto atual fica cheio para todos os processos. */
  async exhaustMinute(provider: CreditedProvider, now = new Date()): Promise<void> {
    await this.repository.exhaustCredits(
      this.serviceDb.db,
      { provider, period: "minute", periodStart: periodStart("minute", now) },
      this.limits(provider).perMinute,
    );
  }

  /** Créditos que ainda cabem hoje (UTC). */
  async remainingToday(provider: CreditedProvider, now = new Date()): Promise<number> {
    const used = await this.repository.creditsUsed(this.serviceDb.db, {
      provider,
      period: "day",
      periodStart: periodStart("day", now),
    });
    return Math.max(0, this.limits(provider).perDay - used);
  }

  /** Apaga as janelas de mais de dois dias. */
  purgeOld(now = new Date()): Promise<number> {
    const before = new Date(periodStart("day", now).getTime() - 2 * 86_400_000);
    return this.repository.purgeCredits(this.serviceDb.db, before);
  }
}
