import { Injectable, Logger } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { CacheService } from "@/infra/cache";
import { Database } from "@/infra/database";
import { AuthAdminClient, MalvoClient } from "@/integrations";
import { ConnectionsService } from "@/modules/connections/connections.service";
import { dashboardCacheKey } from "@/modules/dashboard/dashboard.service";
import { ReportsService } from "@/modules/reports/reports.service";

/**
 * Exclusão de conta (E17, LGPD), na ordem em que nada fica para trás:
 * 1. revoga as conexões na Malvo (o consentimento não pode continuar valendo);
 * 2. apaga os arquivos de relatório do Storage (contrato C3);
 * 3. apaga o usuário no Supabase Auth, o que apaga em cascata todas as tabelas dele;
 * 4. limpa o cache do usuário.
 * Se um passo de fora falha, para antes de apagar o usuário e responde 503: o usuário tenta de
 * novo e os passos já feitos são idempotentes.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly database: Database,
    private readonly connections: ConnectionsService,
    private readonly malvo: MalvoClient,
    private readonly reports: ReportsService,
    private readonly authAdmin: AuthAdminClient,
    private readonly cache: CacheService,
  ) {}

  async deleteAccount(userId: string): Promise<void> {
    const items = await this.database.withUser(userId, (tx) =>
      this.connections.providerItems(tx, userId),
    );
    const malvoItems = items.filter((item) => item.provider === "malvo");
    try {
      for (const item of malvoItems) await this.malvo.deleteItem(item.providerItemId);
    } catch (error) {
      this.logger.error({ userId, err: error }, "falha ao revogar conexão na exclusão de conta");
      throw AppException.upstreamUnavailable(
        "Não conseguimos desconectar seus bancos agora. Nada foi apagado; tente de novo em " +
          "alguns minutos.",
      );
    }
    try {
      await this.reports.purgeUser(userId);
      await this.authAdmin.deleteUser(userId);
    } catch (error) {
      this.logger.error({ userId, err: error }, "falha na exclusão de conta");
      throw AppException.upstreamUnavailable(
        "Não conseguimos terminar a exclusão agora. Tente de novo em alguns minutos.",
      );
    }
    await this.cache.delete(dashboardCacheKey(userId));
    this.logger.log(
      { userId, revokedConnections: malvoItems.length },
      "conta excluída a pedido do usuário",
    );
  }
}
