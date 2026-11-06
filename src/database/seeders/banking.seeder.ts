import { and, eq, gte, sql } from "drizzle-orm";
import { type Db, ServiceDatabase, schema } from "@/infra/database";
import { AnomaliesDetector } from "@/modules/anomalies/anomalies-detector";
import { AnomaliesRepository } from "@/modules/anomalies/anomalies.repository";
import { BudgetSpending } from "@/modules/budgets/budget-spending";
import { BudgetsDetector } from "@/modules/budgets/budgets-detector";
import { BudgetsRepository } from "@/modules/budgets/budgets.repository";
import { CategoriesRepository } from "@/modules/categories/categories.repository";
import { CategoryRuleApplier } from "@/modules/categories/category-rule-applier";
import { CategoryRulesRepository } from "@/modules/categories/category-rules.repository";
import { CategoryTreeService } from "@/modules/categories/category-tree.service";
import { Notifier } from "@/modules/notifications/notifier.service";
import { SpendingProcessor } from "@/modules/spending/spending.processor";
import { SubscriptionsDetector } from "@/modules/subscriptions/subscriptions-detector";
import { SubscriptionsRepository } from "@/modules/subscriptions/subscriptions.repository";
import { DevSeedService } from "@/modules/transactions/dev-seed/dev-seed.service";
import { TransactionsService } from "@/modules/transactions/transactions.service";
import { addMonthsToDayKey } from "@/shared/dates";
import type { SeedContext, Seeder } from "./seeder";

const { bankAccounts, cardBills, transactions } = schema;

/**
 * Banco fictício (`dev_seed`): conta corrente, poupança e cartão (com as faturas fechadas) e uns
 * 6 meses de lançamentos categorizados. Depois roda a mesma detecção do sync (assinaturas,
 * compras fora do padrão, avisos de teto), sem fila: o resultado já sai no banco.
 */
export const BankingSeeder: Seeder = {
  name: "BankingSeeder",
  async run(ctx) {
    const { app, db, userId, now, today, portfolio, log } = ctx;
    const banking = await app.get(DevSeedService).insertBanking(userId, now);
    await db.insert(bankAccounts).values({
      userId,
      connectionId: banking.connectionId,
      providerAccountId: "dev-seed-savings",
      type: "savings",
      name: portfolio.savings.name,
      institutionName: "Banco Dev",
      maskedNumber: portfolio.savings.maskedNumber,
      balanceCents: portfolio.savings.balanceCents,
      balanceUpdatedAt: now,
    });
    await writeCardBills(db, userId, banking.accountIds.card, today);
    await detect(ctx, banking.historyIds, banking.recentIds);
    log(`${banking.transactions} lançamentos em 3 contas`);
  },
};

/** Faturas fechadas dos 3 meses anteriores (compras do mês no cartão) e a fatura aberta. */
async function writeCardBills(db: Db, userId: string, cardId: string, today: string) {
  const from = `${addMonthsToDayKey(today, -3).slice(0, 7)}-01`;
  const month = sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`;
  const rows = await db
    .select({
      month,
      total: sql<string>`sum(case when ${transactions.direction} = 'debit' then ${transactions.amountCents} else -${transactions.amountCents} end)`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.accountId, cardId),
        gte(transactions.occurredOn, from),
        sql`${transactions.kind} <> 'card_bill_payment'`,
        sql`${month} < ${today.slice(0, 7)}`,
      ),
    )
    .groupBy(month);
  const bills = rows
    .map((row) => ({ month: row.month, totalCents: Number(row.total) }))
    .filter((bill) => bill.totalCents > 0);
  if (bills.length > 0) {
    await db.insert(cardBills).values(
      bills.map((bill) => ({
        userId,
        accountId: cardId,
        providerBillId: `dev-seed-bill-${bill.month}`,
        dueOn: addMonthsToDayKey(`${bill.month}-10`, 1),
        totalCents: bill.totalCents,
        minimumPaymentCents: Math.round(bill.totalCents * 0.15),
        allowsInstallments: true,
        financeChargesCents: 0,
      })),
    );
  }
  const [card] = await db
    .select({ balance: bankAccounts.balanceCents, limit: bankAccounts.creditLimitCents })
    .from(bankAccounts)
    .where(eq(bankAccounts.id, cardId));
  const open = Math.max(card?.balance ?? 0, 0);
  await db
    .update(bankAccounts)
    .set({
      availableCreditCents: Math.max((card?.limit ?? 0) - open, 0),
      minimumPaymentCents: Math.round(open * 0.15),
      billClosesOn: `${today.slice(0, 7)}-28`,
      billDueOn: addMonthsToDayKey(`${today.slice(0, 7)}-10`, 1),
      cardBrand: "MASTERCARD",
      cardLevel: "GOLD",
    })
    .where(eq(bankAccounts.id, cardId));
}

/** A detecção do `transactions-synced`, chamada direto (o histórico e as últimas 2 semanas). */
async function detect({ app, userId }: SeedContext, historyIds: string[], recentIds: string[]) {
  const service = new TransactionsService();
  const tree = new CategoryTreeService(new CategoriesRepository());
  const notifier = app.get(Notifier, { strict: false });
  const processor = new SpendingProcessor(
    app.get(ServiceDatabase),
    service,
    new SubscriptionsDetector(service, new SubscriptionsRepository()),
    new BudgetsDetector(new BudgetsRepository(), new BudgetSpending(service, tree), notifier),
    new AnomaliesDetector(service, new AnomaliesRepository(), tree, notifier),
    new CategoryRuleApplier(new CategoryRulesRepository(), service),
  );
  await processor.transactionsSynced({ userId, transactionIds: historyIds, firstSync: true });
  await processor.transactionsSynced({ userId, transactionIds: recentIds, firstSync: false });
}
