import { Module } from "@nestjs/common";
import { AppModule } from "@/app.module";
import { ServiceDatabaseModule } from "@/infra/database";
import { SpendingDetectionModule } from "@/modules/spending/spending-detection.module";

/**
 * O que o `pnpm db:seed` sobe: a aplicação inteira (sem HTTP, sem worker), a conexão de serviço
 * (sem RLS) e a detecção de gastos. Os seeders usam os serviços dela (categorização, simulador,
 * cotações).
 */
@Module({ imports: [AppModule, ServiceDatabaseModule, SpendingDetectionModule] })
export class SeedModule {}
