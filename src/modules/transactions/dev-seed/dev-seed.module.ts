import { Module } from "@nestjs/common";
import { ConfigModule } from "@/config";
import { ServiceDatabaseModule } from "@/infra/database";
import { QueueModule } from "@/infra/queue";
import { CategoriesWorkerModule } from "@/modules/categories/categories-worker.module";
import { TransactionsModule } from "../transactions.module";
import { DevSeedService } from "./dev-seed.service";

/**
 * Módulo raiz do seed de desenvolvimento (`BankingSeeder` do `pnpm db:seed` e o helper dos e2e). Não entra no
 * AppModule nem no WorkerModule: só o script e os testes o sobem.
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
