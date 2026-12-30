import { ServiceDatabase, schema } from "@/infra/database";
import { CategorizationService } from "@/modules/categories/categorization.service";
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
import { TransactionsRepository } from "@/modules/transactions/transactions.repository";
import { TransactionsService } from "@/modules/transactions/transactions.service";
import { normalizeText } from "@/shared/categories";
import { addMonthsToDayKey } from "@/shared/dates";
import type { SeedContext, Seeder } from "./seeder";

const { bankAccounts, bankConnections, cardBills, transactions } = schema;

/**
 * Bancos fictícios (`dev_seed`): duas instituições com conta corrente, poupança e cartões (com
 * as faturas fechadas), e 12 meses de lançamentos sorteados e categorizados como no sync.
 * Depois roda a mesma detecção do sync (assinaturas, compras fora do padrão), sem fila.
 */
export const BankingSeeder: Seeder = {
  name: "BankingSeeder",
  async run(ctx) {
    const { app, db, userId, now, data, log } = ctx;
    const { banks, transactions: generated, balances, bills, recentFrom } = data.banking;
    if (banks.length === 0) return log("sem bancos conectados");
    const categorization = app.get(CategorizationService, { strict: false });

    const inserted = await db.transaction(async (tx) => {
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
            consentExpiresAt: new Date(now.getTime() + data.banking.consentDays * 86_400_000),
            lastSyncedAt: new Date(now.getTime() - 40 * 60_000),
          })
          .returning({ id: bankConnections.id });
        for (const account of bank.accounts) {
          const card = account.type === "credit_card";
          const balance = balances[account.key] ?? 0;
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
              balanceCents: balance,
              creditLimitCents: account.creditLimitCents,
              availableCreditCents: card
                ? Math.max((account.creditLimitCents ?? 0) - balance, 0)
                : null,
              minimumPaymentCents: card ? Math.round(Math.max(balance, 0) * 0.15) : null,
              billClosesOn: card ? `${ctx.today.slice(0, 7)}-28` : null,
              billDueOn: card ? addMonthsToDayKey(`${ctx.today.slice(0, 7)}-10`, 1) : null,
              cardBrand: card ? (bank.key === "a" ? "MASTERCARD" : "VISA") : null,
              cardLevel: card ? (bank.key === "a" ? "PLATINUM" : "GOLD") : null,
              balanceUpdatedAt: now,
            })
            .returning({ id: bankAccounts.id });
          accountIds.set(account.key, row!.id);
        }
      }

      const decisions = await categorization.categorize(
        tx,
        userId,
        generated.map((item) => ({
          key: item.providerTransactionId,
          description: item.description,
          merchantKey: item.merchantName ? normalizeText(item.merchantName) : null,
          providerCategory: item.providerCategory,
          accountId: accountIds.get(item.account)!,
          amountCents: item.amountCents,
          direction: item.direction,
        })),
      );
      const categoryOf = new Map(decisions.map((d) => [d.key, d]));
      const rows = generated.map((item) => {
        const decision = categoryOf.get(item.providerTransactionId);
        return {
          userId,
          accountId: accountIds.get(item.account)!,
          providerTransactionId: item.providerTransactionId,
          occurredOn: item.occurredOn,
          occurredAt: item.occurredAt,
          amountCents: item.amountCents,
          direction: item.direction,
          kind: item.kind,
          status: item.status,
          installmentNumber: item.installmentNumber,
          installmentTotal: item.installmentTotal,
          purchaseTotalCents: item.purchaseTotalCents,
          purchasedOn: item.purchasedOn,
          description: item.description,
          merchantName: item.merchantName,
          merchantKey: item.merchantName ? normalizeText(item.merchantName) : null,
          categoryId: decision?.categoryId ?? null,
          categorySource: decision?.categoryId ? decision.source : null,
          providerCategory: item.providerCategory,
        };
      });
      const ids: { id: string; occurredOn: string }[] = [];
      for (let i = 0; i < rows.length; i += 500) {
        ids.push(
          ...(await tx
            .insert(transactions)
            .values(rows.slice(i, i + 500))
            .returning({ id: transactions.id, occurredOn: transactions.occurredOn })),
        );
      }

      for (const [accountKey, list] of Object.entries(bills)) {
        if (list.length === 0) continue;
        await tx.insert(cardBills).values(
          list.map((bill) => ({
            userId,
            accountId: accountIds.get(accountKey)!,
            providerBillId: `dev-seed-bill-${accountKey}-${bill.month}`,
            dueOn: addMonthsToDayKey(`${bill.month}-10`, 1),
            totalCents: bill.totalCents,
            minimumPaymentCents: Math.round(bill.totalCents * 0.15),
            allowsInstallments: true,
            financeChargesCents: 0,
          })),
        );
      }
      return ids;
    });

    await detect(
      ctx,
      inserted.filter((row) => row.occurredOn < recentFrom).map((row) => row.id),
      inserted.filter((row) => row.occurredOn >= recentFrom).map((row) => row.id),
    );
    const accounts = banks.reduce((sum, bank) => sum + bank.accounts.length, 0);
    log(`${inserted.length} lançamentos em ${accounts} contas de ${banks.length} bancos`);
  },
};

/** A detecção do `transactions-synced`, chamada direto (o histórico e as últimas 2 semanas). */
async function detect({ app, userId }: SeedContext, historyIds: string[], recentIds: string[]) {
  const service = new TransactionsService(new TransactionsRepository());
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
