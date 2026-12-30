import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanLimitsService } from "@/common/plans";
import { Database, type DbExecutor } from "@/infra/database";
import { CategoriesService } from "@/modules/categories/categories.service";
import {
  type TransactionItem,
  TransactionsService,
} from "@/modules/transactions/transactions.service";
import { addDaysToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { dec, toPercentString } from "@/shared/finance";
import { normalizeText } from "@/shared/categories";
import type {
  CreateSubscriptionRequest,
  Subscription,
  SubscriptionListQuery,
  SubscriptionListResponse,
  UpdateSubscriptionRequest,
} from "@/shared/schemas";
import { monthlyAmountCents, stoppedAfterDays, upcomingChargeOn } from "@/shared/subscriptions";
import {
  type NewSubscription,
  type SubscriptionRow,
  SubscriptionsRepository,
} from "./subscriptions.repository";

export interface SubscriptionWithCharges {
  subscription: Subscription;
  /** Desde que dia há cobranças (o plano pode encurtar o período pedido). */
  chargesFrom: string;
  charges: Array<{ occurredOn: string; amountCents: number }>;
}

/** Teto técnico: cada leitura calcula e a projeção repete todas por até 60 meses. PROVISÓRIO. */
const MAX_MANUAL_SUBSCRIPTIONS = 200;
/** Até quantas vezes o valor de uma cobrança pode diferir do valor da assinatura. */
const MAX_PRICE_RATIO = 2;

const duplicate = () => AppException.conflict("Você já tem uma assinatura com esse nome.");
const notFound = () => AppException.notFound("Não encontramos essa assinatura.");

/** Chave da assinatura cadastrada à mão, no formato dos estabelecimentos dos lançamentos. */
function merchantKeyOf(name: string): string {
  const merchantKey = normalizeText(name);
  if (merchantKey.length === 0) {
    throw AppException.invalidField("name", "O nome precisa de letras ou números.");
  }
  return merchantKey;
}

/** Detectada que ficou 2 períodos sem cobrança aparece como parada, mesmo sem sync novo. */
function effectiveStatus(row: SubscriptionRow, today: string): Subscription["status"] {
  if (row.status !== "active" || row.source !== "detected" || !row.lastChargeOn) {
    return row.status as Subscription["status"];
  }
  const limit = addDaysToDayKey(
    row.lastChargeOn,
    stoppedAfterDays(row.period as Subscription["period"]),
  );
  return today > limit ? "stopped" : "active";
}

/** A cadastrada à mão não tem cobranças que atualizem a data: ela avança com o tempo. */
function nextChargeOn(row: SubscriptionRow, today: string): string | null {
  if (row.source !== "manual" || row.status !== "active" || row.nextChargeOn === null) {
    return row.nextChargeOn;
  }
  return upcomingChargeOn(row.nextChargeOn, row.period as Subscription["period"], today);
}

/**
 * Dia do mês em que a assinatura cobra. A previsão de um mês curto já vem encurtada (31 vira 28):
 * vale o maior dia conhecido.
 */
function chargeDay({ nextChargeOn: next, lastChargeOn: last }: SubscriptionRow): number | null {
  const days = [next, last].flatMap((day) => (day === null ? [] : [Number(day.slice(8))]));
  return days.length === 0 ? null : Math.max(...days);
}

/** O nome aparece como palavra inteira ("Max" não é "Maxi") e o valor é da mesma ordem. */
function isLikelyCharge(
  item: Pick<TransactionItem, "merchantKey" | "description" | "amountCents">,
  { merchantKey, lastAmountCents }: SubscriptionRow,
): boolean {
  const hasName = [item.merchantKey ?? "", normalizeText(item.description)].some((text) =>
    ` ${text} `.includes(` ${merchantKey} `),
  );
  return (
    hasName &&
    item.amountCents * MAX_PRICE_RATIO >= lastAmountCents &&
    item.amountCents <= lastAmountCents * MAX_PRICE_RATIO
  );
}

/** Da próxima cobrança para a mais distante; sem data prevista, no fim. */
function byNextCharge(a: Subscription, b: Subscription): number {
  if (a.nextChargeOn === b.nextChargeOn) return 0;
  if (a.nextChargeOn === null) return 1;
  if (b.nextChargeOn === null) return -1;
  return a.nextChargeOn < b.nextChargeOn ? -1 : 1;
}

function toSubscription(row: SubscriptionRow, today: string): Subscription {
  return {
    id: row.id,
    name: row.customName ?? row.name,
    detectedName: row.name,
    categoryId: row.categoryId,
    accountId: row.accountId,
    period: row.period as Subscription["period"],
    amountCents: row.lastAmountCents,
    averageAmountCents: row.averageAmountCents,
    monthlyAmountCents: monthlyAmountCents(
      row.period as Subscription["period"],
      row.lastAmountCents,
    ),
    lastChargeOn: row.lastChargeOn,
    nextChargeOn: nextChargeOn(row, today),
    chargeDay: chargeDay(row),
    priceIncrease:
      row.previousAmountCents !== null && row.priceChangedOn !== null
        ? {
            previousAmountCents: row.previousAmountCents,
            changedOn: row.priceChangedOn,
            pct: toPercentString(
              dec(row.lastAmountCents)
                .minus(row.previousAmountCents)
                .dividedBy(row.previousAmountCents),
            ),
          }
        : null,
    status: effectiveStatus(row, today),
    source: row.source as Subscription["source"],
    confirmed: row.confirmed,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Assinaturas recorrentes (E07) pela API: lista com o total por mês, cadastro manual,
 * renomear, confirmar, ignorar ("não é assinatura") e apagar as manuais. A detecção é do
 * worker (`SubscriptionsDetector`).
 */
@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly database: Database,
    private readonly repository: SubscriptionsRepository,
    private readonly categories: CategoriesService,
    private readonly transactions: TransactionsService,
    private readonly plans: PlanLimitsService,
  ) {}

  async list(
    userId: string,
    query: SubscriptionListQuery,
    now = new Date(),
  ): Promise<SubscriptionListResponse> {
    const today = dayKeyInSaoPaulo(now);
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.list(tx, userId, query.status === "stopped" ? undefined : query.status),
    );
    const data = rows
      .map((row) => toSubscription(row, today))
      .filter((item) => !query.status || item.status === query.status)
      .sort(byNextCharge);
    return {
      data,
      monthlyTotalCents: data
        .filter((item) => item.status === "active")
        .reduce((total, item) => total + item.monthlyAmountCents, 0),
    };
  }

  /**
   * Uma assinatura (ativa ou parada) e as cobranças dela desde `from`, da mais recente à mais
   * antiga, dentro do histórico que o plano mostra. A detectada é achada pelo estabelecimento; a
   * cadastrada à mão, pelo nome e por um valor parecido.
   */
  async getWithCharges(
    userId: string,
    id: string,
    from: string,
    now = new Date(),
  ): Promise<SubscriptionWithCharges> {
    const historyStart = await this.plans.historyStart(userId, now);
    const chargesFrom = historyStart !== null && historyStart > from ? historyStart : from;
    return this.database.withUser(userId, async (tx) => {
      const row = await this.repository.find(tx, userId, id);
      if (!row || row.status === "ignored") throw notFound();
      const isManual = row.source === "manual";
      const found = await this.transactions.listAll(tx, userId, {
        from: chargesFrom,
        accountIds: row.accountId ? [row.accountId] : undefined,
        directions: ["debit"],
        ...(isManual ? { search: row.name } : { merchantKeys: [row.merchantKey] }),
      });
      const charges = isManual ? found.filter((item) => isLikelyCharge(item, row)) : found;
      return {
        subscription: toSubscription(row, dayKeyInSaoPaulo(now)),
        chargesFrom,
        charges: charges.map(({ occurredOn, amountCents }) => ({ occurredOn, amountCents })),
      };
    });
  }

  async create(
    userId: string,
    body: CreateSubscriptionRequest,
    now = new Date(),
  ): Promise<Subscription> {
    if (body.categoryId) await this.categories.assertExists(userId, body.categoryId);
    const merchantKey = merchantKeyOf(body.name);
    const values: NewSubscription = {
      merchantKey,
      name: body.name,
      customName: null,
      categoryId: body.categoryId ?? null,
      accountId: null,
      period: body.period,
      averageAmountCents: body.amountCents,
      lastAmountCents: body.amountCents,
      lastChargeOn: null,
      nextChargeOn: body.nextChargeOn ?? null,
      previousAmountCents: null,
      priceChangedOn: null,
      status: "active",
      source: "manual",
      confirmed: true,
    };
    const row = await this.database.withUser(userId, async (tx) => {
      await this.repository.lockUserSubscriptions(tx, userId);
      const [existing] = await this.repository.byMerchantKeys(tx, userId, [merchantKey]);
      if (existing && existing.status !== "ignored") throw duplicate();
      if ((await this.repository.countManual(tx, userId)) >= MAX_MANUAL_SUBSCRIPTIONS) {
        throw AppException.conflict(
          `Você chegou ao limite de ${MAX_MANUAL_SUBSCRIPTIONS} assinaturas cadastradas. ` +
            "Apague uma para cadastrar outra.",
        );
      }
      if (!existing) return this.repository.insert(tx, userId, values);
      // Marcada antes como "não é assinatura" e cadastrada agora: a mesma linha volta a valer.
      return (await this.repository.update(tx, userId, existing.id, values))!;
    });
    return toSubscription(row, dayKeyInSaoPaulo(now));
  }

  async update(
    userId: string,
    id: string,
    body: UpdateSubscriptionRequest,
    now = new Date(),
  ): Promise<Subscription> {
    if (body.categoryId) await this.categories.assertExists(userId, body.categoryId);
    const row = await this.database.withUser(userId, async (tx) => {
      const current = await this.repository.find(tx, userId, id);
      if (!current) return null;
      const manual = current.source === "manual";
      const patch: Partial<NewSubscription> = {};
      if (body.name !== undefined) {
        if (manual) Object.assign(patch, await this.renameManual(tx, userId, current, body.name));
        else patch.customName = body.name;
      }
      if (body.status !== undefined) patch.status = body.status;
      if (body.confirmed !== undefined) patch.confirmed = body.confirmed;
      for (const field of ["amountCents", "period", "nextChargeOn", "categoryId"] as const) {
        if (body[field] !== undefined && !manual) {
          throw AppException.invalidField(
            field,
            "Em assinatura detectada, esse dado vem dos lançamentos.",
          );
        }
      }
      if (body.amountCents !== undefined) {
        patch.averageAmountCents = body.amountCents;
        patch.lastAmountCents = body.amountCents;
      }
      if (body.period !== undefined) patch.period = body.period;
      if (body.nextChargeOn !== undefined) patch.nextChargeOn = body.nextChargeOn;
      if (body.categoryId !== undefined) patch.categoryId = body.categoryId;
      return this.repository.update(tx, userId, id, patch);
    });
    if (!row) throw notFound();
    return toSubscription(row, dayKeyInSaoPaulo(now));
  }

  /**
   * O nome da cadastrada à mão é também a chave dela: sem trocar os dois, o nome antigo ficaria
   * ocupado e o novo poderia ser cadastrado de novo.
   */
  private async renameManual(
    tx: DbExecutor,
    userId: string,
    current: SubscriptionRow,
    name: string,
  ): Promise<Pick<NewSubscription, "name" | "merchantKey">> {
    const merchantKey = merchantKeyOf(name);
    if (merchantKey !== current.merchantKey) {
      await this.repository.lockUserSubscriptions(tx, userId);
      const [existing] = await this.repository.byMerchantKeys(tx, userId, [merchantKey]);
      if (existing && existing.status !== "ignored") throw duplicate();
      if (existing) await this.repository.remove(tx, userId, existing.id);
    }
    return { name, merchantKey };
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.database.withUser(userId, async (tx) => {
      const current = await this.repository.find(tx, userId, id);
      if (!current) throw notFound();
      if (current.source !== "manual") {
        throw AppException.conflict(
          'Assinatura detectada não se apaga: marque como "não é assinatura".',
        );
      }
      await this.repository.remove(tx, userId, id);
    });
  }

  /**
   * Estabelecimentos que já são assinatura (ativas e paradas): a sugestão de gasto recorrente
   * não repete o que a tela de assinaturas já mostra.
   */
  merchantKeys(userId: string): Promise<string[]> {
    return this.database.withUser(userId, (tx) => this.repository.merchantKeys(tx, userId));
  }
}
