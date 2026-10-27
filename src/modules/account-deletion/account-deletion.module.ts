import { Module } from "@nestjs/common";
import { ConnectionsModule } from "@/modules/connections/connections.module";
import { ReportsModule } from "@/modules/reports/reports.module";
import { AccountDeletionController } from "./account-deletion.controller";
import { AccountDeletionService } from "./account-deletion.service";

/** Exclusão de conta (E17). Usa o C1 (conexões) e o C3 (`ReportsService.purgeUser`). */
@Module({
  imports: [ConnectionsModule, ReportsModule],
  controllers: [AccountDeletionController],
  providers: [AccountDeletionService],
})
export class AccountDeletionModule {}
