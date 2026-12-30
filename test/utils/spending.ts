import { Test } from "@nestjs/testing";
import { ServiceDatabase } from "@/infra/database";
import { HTTP_FETCH, IntegrationsModule } from "@/integrations";
import { AnomaliesDetector } from "@/modules/anomalies/anomalies-detector";
import { AnomaliesRepository } from "@/modules/anomalies/anomalies.repository";
import { BudgetSpending } from "@/modules/budgets/budget-spending";
import { BudgetsDetector } from "@/modules/budgets/budgets-detector";
import { BudgetsRepository } from "@/modules/budgets/budgets.repository";
import { CategoriesRepository } from "@/modules/categories/categories.repository";
import { CategoryRuleApplier } from "@/modules/categories/category-rule-applier";
import { CategoryRulesRepository } from "@/modules/categories/category-rules.repository";
import { CategoryTreeService } from "@/modules/categories/category-tree.service";
import { DeliveryService } from "@/modules/notifications/delivery.service";
import { NotificationsWorkerModule } from "@/modules/notifications/notifications-worker.module";
import { Notifier } from "@/modules/notifications/notifier.service";
import { SpendingProcessor } from "@/modules/spending/spending.processor";
import { SubscriptionsDetector } from "@/modules/subscriptions/subscriptions-detector";
import { SubscriptionsRepository } from "@/modules/subscriptions/subscriptions.repository";
import { DevSeedModule } from "@/modules/transactions/dev-seed/dev-seed.module";
import { DevSeedService } from "@/modules/transactions/dev-seed/dev-seed.service";
import { TransactionsRepository } from "@/modules/transactions/transactions.repository";
import { TransactionsService } from "@/modules/transactions/transactions.service";
import { fixtureFetch } from "./fixture-fetch";

/**
 * Seed do C1 + o `SpendingProcessor` com os detectores de verdade, montado à mão: sem o worker
 * do BullMQ da fila `spending`, o teste chama o job direto e não disputa a fila com os jobs que
 * o seed enfileira. O `Notifier` e a entrega (push e e-mail falsos) vêm do módulo de
 * notificações do worker.
 */
export async function createSpendingRig() {
  const fake = fixtureFetch();
  const moduleRef = await Test.createTestingModule({
    imports: [DevSeedModule, IntegrationsModule, NotificationsWorkerModule],
  })
    .overrideProvider(HTTP_FETCH)
    .useValue(fake.fetchFn)
    .compile();
  const app = await moduleRef.createNestApplication({ logger: ["error"] }).init();
  const transactions = new TransactionsService(new TransactionsRepository());
  const tree = new CategoryTreeService(new CategoriesRepository());
  const processor = new SpendingProcessor(
    app.get(ServiceDatabase),
    transactions,
    new SubscriptionsDetector(transactions, new SubscriptionsRepository()),
    new BudgetsDetector(
      new BudgetsRepository(),
      new BudgetSpending(transactions, tree),
      app.get(Notifier),
    ),
    new AnomaliesDetector(transactions, new AnomaliesRepository(), tree, app.get(Notifier)),
    new CategoryRuleApplier(new CategoryRulesRepository(), transactions),
  );
  const seeder = app.get(DevSeedService);
  return {
    app,
    processor,
    delivery: app.get(DeliveryService, { strict: false }),
    seed: (userId: string, now = new Date()) => seeder.seedUser(userId, now),
    /** Seed e os dois `transactions-synced`, como o sync faria. */
    async seedAndSync(userId: string, now = new Date()) {
      const seed = await seeder.seedUser(userId, now);
      await processor.transactionsSynced({
        userId,
        transactionIds: seed.historyIds,
        firstSync: true,
      });
      await processor.transactionsSynced({
        userId,
        transactionIds: seed.recentIds,
        firstSync: false,
      });
      return seed;
    },
    close: () => app.close(),
  };
}
