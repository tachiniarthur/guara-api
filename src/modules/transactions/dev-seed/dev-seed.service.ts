import { Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { AppConfig } from "@/config";
import { ServiceDatabase, schema } from "@/infra/database";
import { CategorizationService } from "@/modules/categories/categorization.service";
import { normalizeText } from "@/shared/categories";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { TransactionsSyncedProducer } from "../transactions-synced.producer";
import { type DevSeedAccountKey, generateDevSeed } from "./generator";

const { bankConnections, bankAccounts, planSubscriptions, transactions } = schema;

const INSTITUTION = "Banco Dev";
const ACCOUNTS: Record<
  DevSeedAccountKey,
  { type: string; name: string; maskedNumber: string; creditLimitCents: number | null }
> = {
  checking: {
    type: "checking",
    name: "Conta corrente",
    maskedNumber: "•••• 1234",
    creditLimitCents: null,
  },
  card: {
    type: "credit_card",
    name: "Cartão de crédito",
    maskedNumber: "•••• 9876",
    creditLimitCents: 800_000,
  },
};
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export interface DevSeedResult {
  userId: string;
  connectionId: string;
  accountIds: Record<DevSeedAccountKey, string>;
  transactions: number;
  /** Ids do histórico (`firstSync: true`) e das últimas 2 semanas (`firstSync: false`). */
  historyIds: string[];
  recentIds: string[];
}

/**
 * Grava o seed de desenvolvimento de um usuário (contrato C1): uma conexão `dev_seed`, conta
 * corrente e cartão, e os lançamentos do `generateDevSeed`, categorizados pelo `categorize` (C2)
 * como no sync. Rodar de novo apaga e recria só a conexão `dev_seed` desse usuário. Simula o
 * sync: o histórico vai num `transactions-synced` com `firstSync: true` e as últimas 2 semanas
 * num segundo, com `firstSync: false`.
 *
 * Só no ambiente local: recusa `NODE_ENV=production` e banco ou Supabase fora do localhost.
 */
@Injectable()
export class DevSeedService {
  constructor(
    private readonly config: AppConfig,
    private readonly serviceDb: ServiceDatabase,
    private readonly categorization: CategorizationService,
    private readonly producer: TransactionsSyncedProducer,
  ) {}

  assertLocal(): void {
    if (this.config.get("NODE_ENV") === "production") {
      throw new Error("seed de desenvolvimento recusado: NODE_ENV=production");
    }
    for (const key of ["DATABASE_URL", "DATABASE_SERVICE_URL", "SUPABASE_URL"] as const) {
      const host = new URL(this.config.get(key)).hostname;
      if (!LOCAL_HOSTS.has(host)) {
        throw new Error(`seed de desenvolvimento recusado: ${key} não aponta para o localhost`);
      }
    }
  }

  /** Grava e enfileira os dois `transactions-synced`, como o sync faria (e2e e Supabase local). */
  async seedUser(userId: string, now = new Date()): Promise<DevSeedResult> {
    this.assertLocal();
    const result = await this.insertBanking(userId, now);
    await this.producer.enqueue({ userId, transactionIds: result.historyIds, firstSync: true });
    await this.producer.enqueue({ userId, transactionIds: result.recentIds, firstSync: false });
    return result;
  }

  /**
   * Só grava a conexão, as contas e os lançamentos categorizados, sem fila nem checagem de
   * ambiente. Usado pelo `BankingSeeder` (`pnpm db:seed`), que roda a detecção na hora.
   */
  async insertBanking(userId: string, now = new Date()): Promise<DevSeedResult> {
    const data = generateDevSeed(dayKeyInSaoPaulo(now));

    const result = await this.serviceDb.db.transaction(async (tx) => {
      // Todo plano é pago: sem plano, o usuário do seed ganha o Pro (sem vencimento). Quem já
      // tem plano fica com ele (o e2e escolhe o plano antes de chamar o seed).
      await tx
        .insert(planSubscriptions)
        .values({ userId, planId: "pro", status: "active", source: "dev" })
        .onConflictDoNothing();
      await tx
        .delete(bankConnections)
        .where(and(eq(bankConnections.userId, userId), eq(bankConnections.provider, "dev_seed")));
      const [connection] = await tx
        .insert(bankConnections)
        .values({
          userId,
          provider: "dev_seed",
          providerItemId: `dev-seed-${userId}`,
          institutionName: INSTITUTION,
          status: "active",
          consentExpiresAt: new Date(now.getTime() + 330 * 24 * 60 * 60 * 1000),
          lastSyncedAt: now,
        })
        .returning({ id: bankConnections.id });

      const accountIds = {} as Record<DevSeedAccountKey, string>;
      for (const key of ["checking", "card"] as const) {
        const account = ACCOUNTS[key];
        const [row] = await tx
          .insert(bankAccounts)
          .values({
            userId,
            connectionId: connection!.id,
            providerAccountId: `dev-seed-${key}`,
            type: account.type,
            name: account.name,
            institutionName: INSTITUTION,
            maskedNumber: account.maskedNumber,
            balanceCents: data.balances[key],
            creditLimitCents: account.creditLimitCents,
            balanceUpdatedAt: now,
          })
          .returning({ id: bankAccounts.id });
        accountIds[key] = row!.id;
      }

      const categorized = await this.categorization.categorize(
        tx,
        userId,
        data.transactions.map((item) => ({
          key: item.providerTransactionId,
          description: item.description,
          merchantKey: item.merchantName ? normalizeText(item.merchantName) : null,
          providerCategory: item.providerCategory,
          accountId: accountIds[item.account],
          amountCents: item.amountCents,
          direction: item.direction,
        })),
      );
      const categoryOf = new Map(categorized.map((item) => [item.key, item]));

      const rows = data.transactions.map((item) => {
        const decision = categoryOf.get(item.providerTransactionId);
        return {
          userId,
          accountId: accountIds[item.account],
          providerTransactionId: item.providerTransactionId,
          occurredOn: item.occurredOn,
          occurredAt: item.occurredAt,
          amountCents: item.amountCents,
          direction: item.direction,
          kind: item.kind,
          description: item.description,
          merchantName: item.merchantName,
          merchantKey: item.merchantName ? normalizeText(item.merchantName) : null,
          categoryId: decision?.categoryId ?? null,
          categorySource: decision?.categoryId ? decision.source : null,
          providerCategory: item.providerCategory,
        };
      });
      const inserted: Array<{ id: string; occurredOn: string }> = [];
      for (let start = 0; start < rows.length; start += 500) {
        inserted.push(
          ...(await tx
            .insert(transactions)
            .values(rows.slice(start, start + 500))
            .returning({ id: transactions.id, occurredOn: transactions.occurredOn })),
        );
      }
      return { connectionId: connection!.id, accountIds, inserted };
    });

    const historyIds = result.inserted
      .filter((row) => row.occurredOn < data.recentFrom)
      .map((row) => row.id);
    const recentIds = result.inserted
      .filter((row) => row.occurredOn >= data.recentFrom)
      .map((row) => row.id);
    return {
      userId,
      connectionId: result.connectionId,
      accountIds: result.accountIds,
      transactions: result.inserted.length,
      historyIds,
      recentIds,
    };
  }
}
