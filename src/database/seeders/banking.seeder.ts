import { type DbExecutor, schema } from "@/infra/database";
import { CategorizationService } from "@/modules/categories/categorization.service";
import { SpendingDetectionService } from "@/modules/spending/spending-detection.service";
import type { SeedAccount, SeedBank } from "./data/banking/banking.types";
import { billDueOn } from "./data/banking/bills-and-balances";
import { insertTransactions, type InsertedTransaction } from "./insert-transactions";
import type { SeedContext, Seeder } from "./seeder";

const { bankAccounts, bankConnections, cardBills } = schema;

const DAY_MS = 86_400_000;
/** A última sincronização foi há pouco, como numa conta em uso. */
const LAST_SYNC_AGO_MS = 40 * 60_000;
/** Parte da fatura que vale como pagamento mínimo. */
const MINIMUM_PAYMENT_RATE = 0.15;

const CARD_PRODUCTS: Record<string, { cardBrand: string; cardLevel: string }> = {
  a: { cardBrand: "MASTERCARD", cardLevel: "PLATINUM" },
  b: { cardBrand: "VISA", cardLevel: "GOLD" },
};

const minimumPaymentOf = (billCents: number) => Math.round(billCents * MINIMUM_PAYMENT_RATE);

/**
 * Bancos fictícios (`dev_seed`): duas instituições com conta corrente, poupança e cartões (com
 * as faturas fechadas), e 12 meses de lançamentos sorteados e categorizados como no sync.
 * Depois roda a mesma detecção do sync (assinaturas, compras fora do padrão), sem fila.
 */
export const BankingSeeder: Seeder = {
  name: "BankingSeeder",
  async run(ctx) {
    const { app, db, userId, data, log } = ctx;
    const { banks, transactions } = data.banking;
    if (banks.length === 0) return log("sem bancos conectados");

    const inserted = await db.transaction(async (tx) => {
      const accountIds = await insertBanks(tx, ctx);
      const rows = await insertTransactions(tx, app.get(CategorizationService, { strict: false }), {
        userId,
        accountIds,
        items: transactions,
      });
      await insertBills(tx, ctx, accountIds);
      return rows;
    });
    await detect(ctx, inserted);

    log(
      `${inserted.length} lançamentos em ${countAccounts(banks)} contas de ${banks.length} bancos`,
    );
  },
};

const countAccounts = (banks: readonly SeedBank[]) =>
  banks.reduce((sum, bank) => sum + bank.accounts.length, 0);

/** Conexões e contas. Devolve o id de cada conta pela chave do gerador. */
async function insertBanks(
  tx: DbExecutor,
  { userId, now, today, data }: SeedContext,
): Promise<Map<string, string>> {
  const { banks, balances, consentDays } = data.banking;
  const accountIds = new Map<string, string>();
  for (const bank of banks) {
    const [connection] = await tx
      .insert(bankConnections)
      .values({
        userId,
        provider: "dev_seed",
        providerItemId: `dev-seed-${userId}-${bank.key}`,
        institutionName: bank.institution,
        status: "active",
        consentExpiresAt: new Date(now.getTime() + consentDays * DAY_MS),
        lastSyncedAt: new Date(now.getTime() - LAST_SYNC_AGO_MS),
      })
      .returning({ id: bankConnections.id });
    for (const account of bank.accounts) {
      const balanceCents = balances[account.key] ?? 0;
      const [row] = await tx
        .insert(bankAccounts)
        .values({
          userId,
          connectionId: connection!.id,
          providerAccountId: `dev-seed-${account.key}`,
          type: account.type,
          name: account.name,
          institutionName: bank.institution,
          maskedNumber: account.maskedNumber,
          balanceCents,
          creditLimitCents: account.creditLimitCents,
          balanceUpdatedAt: now,
          ...(account.type === "credit_card" && cardFields({ bank, account, balanceCents, today })),
        })
        .returning({ id: bankAccounts.id });
      accountIds.set(account.key, row!.id);
    }
  }
  return accountIds;
}

interface CardInput {
  bank: SeedBank;
  account: SeedAccount;
  /** A fatura aberta. */
  balanceCents: number;
  today: string;
}

function cardFields({ bank, account, balanceCents, today }: CardInput) {
  const month = today.slice(0, 7);
  return {
    ...CARD_PRODUCTS[bank.key],
    availableCreditCents: Math.max((account.creditLimitCents ?? 0) - balanceCents, 0),
    minimumPaymentCents: minimumPaymentOf(Math.max(balanceCents, 0)),
    billClosesOn: `${month}-28`,
    billDueOn: billDueOn(month),
  };
}

/** As faturas fechadas de cada cartão. */
async function insertBills(
  tx: DbExecutor,
  { userId, data }: SeedContext,
  accountIds: ReadonlyMap<string, string>,
): Promise<void> {
  const rows = Object.entries(data.banking.bills).flatMap(([accountKey, bills]) =>
    bills.map(({ month, totalCents }) => ({
      userId,
      accountId: accountIds.get(accountKey)!,
      providerBillId: `dev-seed-bill-${accountKey}-${month}`,
      dueOn: billDueOn(month),
      totalCents,
      minimumPaymentCents: minimumPaymentOf(totalCents),
      allowsInstallments: true,
      financeChargesCents: 0,
    })),
  );
  if (rows.length > 0) await tx.insert(cardBills).values(rows);
}

/** A detecção do sync, chamada direto: o histórico e depois as últimas 2 semanas. */
async function detect(
  { app, userId, data }: SeedContext,
  inserted: readonly InsertedTransaction[],
): Promise<void> {
  const detection = app.get(SpendingDetectionService, { strict: false });
  const { recentFrom } = data.banking;
  const idsWhere = (isIncluded: (day: string) => boolean) =>
    inserted.filter((row) => isIncluded(row.occurredOn)).map((row) => row.id);
  await detection.detectInSynced({
    userId,
    transactionIds: idsWhere((day) => day < recentFrom),
    firstSync: true,
  });
  await detection.detectInSynced({
    userId,
    transactionIds: idsWhere((day) => day >= recentFrom),
    firstSync: false,
  });
}
