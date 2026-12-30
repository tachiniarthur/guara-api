import { Module } from "@nestjs/common";
import { ConfigModule } from "@/config";
import { ServiceDatabaseModule } from "@/infra/database";
import { QueueModule } from "@/infra/queue";
import { CategoriesWorkerModule } from "@/modules/categories/categories-worker.module";
import { TransactionsModule } from "../transactions.module";
import { DevSeedService } from "./dev-seed.service";

/**
 * Módulo raiz dos lançamentos dos e2e (`test/utils/dev-seed.ts` e `test/utils/spending.ts`). Não
 * entra no AppModule, no WorkerModule nem no `pnpm db:seed`: só os testes o sobem.
 */
@Module({
  imports: [
    ConfigModule,
    ServiceDatabaseModule,
    QueueModule,
    CategoriesWorkerModule,
    TransactionsModule,
  ],
  providers: [DevSeedService],
  exports: [DevSeedService],
})
export class DevSeedModule {}
