import { Injectable, Logger } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { MalvoClient } from "@/integrations";
import { UsersService } from "@/modules/users/users.service";

/**
 * Regra do titular: todo banco conectado pelo Open Finance precisa estar no CPF da conta. Chamar
 * quando a Malvo avisar que o item ficou pronto (E01), ANTES de gravar a conexão:
 * - CPF diferente, CNPJ ou titular sem documento: desfaz a autorização na Malvo e recusa
 *   (`CPF_MISMATCH`); nada do banco é guardado;
 * - conta ainda sem CPF: desfaz e recusa (`CPF_REQUIRED`), porque não há com o que comparar;
 * - igual: marca o CPF da conta como confirmado pelo banco (`profiles.cpf_verified_at`, só na
 *   primeira vez).
 * A comparação usa o índice cego (`UsersService.confirmCpf`): o CPF da conta não é decifrado.
 */
@Injectable()
export class HolderCpfService {
  private readonly logger = new Logger(HolderCpfService.name);

  constructor(
    private readonly malvo: MalvoClient,
    private readonly users: UsersService,
  ) {}

  /** Chamar fora de transação: consulta a Malvo no meio. */
  async assertSameHolder(userId: string, itemId: string): Promise<void> {
    if (!(await this.users.hasCpf(userId))) {
      await this.revoke(userId, itemId);
      throw AppException.cpfRequired();
    }
    const { document } = await this.malvo.getItemIdentity(itemId);
    if (!(await this.users.confirmCpf(userId, document))) {
      await this.revoke(userId, itemId);
      throw AppException.cpfMismatch();
    }
  }

  /** Desfaz o consentimento na Malvo; uma falha aqui não libera a conexão (ela já foi recusada). */
  private async revoke(userId: string, itemId: string): Promise<void> {
    try {
      await this.malvo.deleteItem(itemId);
    } catch (error) {
      this.logger.error({ userId, err: error }, "falha ao desfazer conexão de outro titular");
    }
  }
}
