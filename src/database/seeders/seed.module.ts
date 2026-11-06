import { Module } from "@nestjs/common";
import { AppModule } from "@/app.module";
import { DevSeedModule } from "@/modules/transactions/dev-seed/dev-seed.module";

/**
 * O que o `pnpm db:seed` sobe: a aplicação inteira (sem HTTP, sem worker) e o gravador de
 * lançamentos do seed. Os seeders usam os serviços dela (categorização, simulador, cotações).
 */
@Module({ imports: [AppModule, DevSeedModule] })
export class SeedModule {}
