import { Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { AppConfig } from "@/config";
import { insertTransactions } from "@/database/seeders/insert-transactions";
import { type DbExecutor, ServiceDatabase, schema } from "@/infra/database";
import { CategorizationService } from "@/modules/categories/categorization.service";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { TransactionsSyncedProducer } from "../transactions-synced.producer";
import { type DevSeedAccountKey, generateDevSeed } from "./generator";

const { bankConnections, bankAccounts, planSubscriptions } = schema;

const INSTITUTION = "Banco Dev";
const CONSENT_DAYS = 330;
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

interface NewDevAccount {
  userId: string;
  connectionId: string;
  key: DevSeedAccountKey;
  balanceCents: number;
  now: Date;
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

  /** Grava a conexão, as contas e os lançamentos categorizados. */
  private async insertBanking(userId: string, now: Date): Promise<DevSeedResult> {
    const data = generateDevSeed(dayKeyInSaoPaulo(now));
    const { connectionId, accountIds, inserted } = await this.serviceDb.db.transaction(
      async (tx) => {
        await this.ensurePlan(tx, userId);
        const connectionId = await this.replaceConnection(tx, userId, now);
        const accountIds = {
          checking: await this.insertAccount(tx, {
            userId,
            connectionId,
            key: "checking",
            balanceCents: data.balances.checking,
            now,
          }),
          card: await this.insertAccount(tx, {
            userId,
            connectionId,
            key: "card",
            balanceCents: data.balances.card,
            now,
          }),
        };
        const inserted = await insertTransactions(tx, this.categorization, {
          userId,
          accountIds: new Map(Object.entries(accountIds)),
          items: data.transactions,
        });
        return { connectionId, accountIds, inserted };
      },
    );
    const idsWhere = (isIncluded: (day: string) => boolean) =>
      inserted.filter((row) => isIncluded(row.occurredOn)).map((row) => row.id);
    return {
      userId,
      connectionId,
      accountIds,
      transactions: inserted.length,
      historyIds: idsWhere((day) => day < data.recentFrom),
      recentIds: idsWhere((day) => day >= data.recentFrom),
    };
  }

  /**
   * Todo plano é pago: sem plano, o usuário do seed ganha o Pro (sem vencimento). Quem já tem
   * plano fica com ele (o e2e escolhe o plano antes de chamar o seed).
   */
  private async ensurePlan(tx: DbExecutor, userId: string): Promise<void> {
    await tx
      .insert(planSubscriptions)
      .values({ userId, planId: "pro", status: "active", source: "dev" })
      .onConflictDoNothing();
  }

  private async replaceConnection(tx: DbExecutor, userId: string, now: Date): Promise<string> {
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
        consentExpiresAt: new Date(now.getTime() + CONSENT_DAYS * 86_400_000),
        lastSyncedAt: now,
      })
      .returning({ id: bankConnections.id });
    return connection!.id;
  }

  private async insertAccount(
    tx: DbExecutor,
    { userId, connectionId, key, balanceCents, now }: NewDevAccount,
  ): Promise<string> {
    const [row] = await tx
      .insert(bankAccounts)
      .values({
        ...ACCOUNTS[key],
        userId,
        connectionId,
        providerAccountId: `dev-seed-${key}`,
        institutionName: INSTITUTION,
        balanceCents,
        balanceUpdatedAt: now,
      })
      .returning({ id: bankAccounts.id });
    return row!.id;
  }
}
