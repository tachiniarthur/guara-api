import { Injectable, Logger } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { AuthAdminClient, MalvoClient } from "@/integrations";
import { ConnectionsService } from "@/modules/connections/connections.service";
import { ReportsService } from "@/modules/reports/reports.service";

/**
 * Exclusão de conta (E17, LGPD), na ordem em que nada fica para trás:
 * 1. revoga as conexões na Malvo (o consentimento não pode continuar valendo);
 * 2. apaga os arquivos de relatório do Storage (contrato C3);
 * 3. apaga o usuário no Supabase Auth, o que apaga em cascata todas as tabelas dele;
 * 4. repete o passo 2, para o arquivo que o worker gravou nesse meio-tempo.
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
        "Não conseguimos concluir a exclusão agora. Alguns bancos podem já ter sido " +
          "desconectados; tente de novo em alguns minutos.",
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
    // Um relatório que terminava de ser gerado pode ter gravado o arquivo depois da limpeza. A
    // conta já não existe: se falhar aqui, a limpeza diária do Storage apaga.
    await this.reports.purgeUser(userId).catch((error: unknown) => {
      this.logger.warn({ userId, err: error }, "segunda limpeza dos relatórios falhou");
    });
    this.logger.log(
      { userId, revokedConnections: malvoItems.length },
      "conta excluída a pedido do usuário",
    );
  }
}
