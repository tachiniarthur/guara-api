import { Test } from "@nestjs/testing";
import { HTTP_FETCH, IntegrationsModule } from "@/integrations";
import { DeliveryRepository } from "@/modules/notifications/delivery.repository";
import { DeliveryService } from "@/modules/notifications/delivery.service";
import { NotificationsRepository } from "@/modules/notifications/notifications.repository";
import { SpendingDetectionModule } from "@/modules/spending/spending-detection.module";
import { SpendingDetectionService } from "@/modules/spending/spending-detection.service";
import { DevSeedModule } from "@/modules/transactions/dev-seed/dev-seed.module";
import { DevSeedService } from "@/modules/transactions/dev-seed/dev-seed.service";
import { fixtureFetch } from "./fixture-fetch";

/**
 * Lançamentos do `DevSeedService` + a detecção de gastos do worker, sem nenhum processor: o teste
 * chama a detecção e a entrega (push e e-mail falsos) direto e não disputa as filas com os jobs
 * que o seed e os avisos enfileiram.
 */
export async function createSpendingRig() {
  const fake = fixtureFetch();
  const moduleRef = await Test.createTestingModule({
    imports: [DevSeedModule, IntegrationsModule, SpendingDetectionModule],
    providers: [DeliveryService, DeliveryRepository, NotificationsRepository],
  })
    .overrideProvider(HTTP_FETCH)
    .useValue(fake.fetchFn)
    .compile();
  const app = await moduleRef.createNestApplication({ logger: ["error"] }).init();
  const detection = app.get(SpendingDetectionService, { strict: false });
  const seeder = app.get(DevSeedService);
  return {
    app,
    detection,
    delivery: app.get(DeliveryService),
    seed: (userId: string, now = new Date()) => seeder.seedUser(userId, now),
    /** Seed e os dois `transactions-synced`, como o sync faria. */
    async seedAndSync(userId: string, now = new Date()) {
      const seed = await seeder.seedUser(userId, now);
      await detection.detectInSynced({
        userId,
        transactionIds: seed.historyIds,
        firstSync: true,
      });
      await detection.detectInSynced({ userId, transactionIds: seed.recentIds, firstSync: false });
      return seed;
    },
    close: () => app.close(),
  };
}
