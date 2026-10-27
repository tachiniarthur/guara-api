import { Test } from "@nestjs/testing";
import { DevSeedModule } from "@/modules/transactions/dev-seed/dev-seed.module";
import { DevSeedService } from "@/modules/transactions/dev-seed/dev-seed.service";

/**
 * Helper dos e2e (contrato C1): grava para um usuário do teste o mesmo conjunto do
 * `pnpm db:seed:dev` (conta corrente, cartão e uns 6 meses de lançamentos categorizados),
 * enfileirando os dois `transactions-synced`. Feche com `close()` no `afterAll`.
 */
export async function createDevSeeder() {
  const moduleRef = await Test.createTestingModule({ imports: [DevSeedModule] }).compile();
  const app = await moduleRef.createNestApplication({ logger: ["error"] }).init();
  const service = app.get(DevSeedService);
  return {
    app,
    seed: (userId: string, now = new Date()) => service.seedUser(userId, now),
    close: () => app.close(),
  };
}
