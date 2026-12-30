import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { AuthAdminClient } from "@/integrations";
import { AccountsRepository } from "./accounts.repository";

/** Cadastro sem o código confirmado há mais que isto é apagado. */
export const UNCONFIRMED_MAX_AGE_DAYS = 7;
/** Quantos por execução (o resto fica para o dia seguinte). */
const BATCH = 200;

export interface UnconfirmedCleanupResult {
  found: number;
  deleted: number;
  failed: number;
}

/**
 * Job `cleanup-unconfirmed-users`: o "Criar conta" cria o usuário no Supabase Auth antes do
 * código de 6 dígitos, e quem desiste fica lá. Uma vez por dia, apaga quem não confirmou o
 * e-mail há mais de 7 dias (`stale_unconfirmed_users`, migração 0033), pela API de
 * administração do Supabase. Esses usuários não têm nada no Guará (perfil só depois do código).
 * O log leva só as contagens, nunca e-mails.
 */
@Injectable()
export class UnconfirmedCleanupService {
  private readonly logger = new Logger(UnconfirmedCleanupService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: AccountsRepository,
    private readonly authAdmin: AuthAdminClient,
  ) {}

  async run(): Promise<UnconfirmedCleanupResult> {
    const ids = await this.repository.listStaleUnconfirmed(
      this.serviceDb.db,
      UNCONFIRMED_MAX_AGE_DAYS,
      BATCH,
    );
    const result: UnconfirmedCleanupResult = { found: ids.length, deleted: 0, failed: 0 };
    for (const id of ids) {
      try {
        await this.authAdmin.deleteUser(id);
        result.deleted += 1;
      } catch (error) {
        result.failed += 1;
        this.logger.error({ userId: id, err: error }, "falha ao apagar cadastro não confirmado");
      }
    }
    this.logger.log(result, "cadastros não confirmados apagados");
    return result;
  }
}
