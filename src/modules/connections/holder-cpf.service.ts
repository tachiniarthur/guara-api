import { Injectable, Logger } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { AppException } from "@/common/errors";
import { CryptoService } from "@/infra/crypto";
import { type DbExecutor, schema } from "@/infra/database";
import { MalvoClient } from "@/integrations";
import { isValidCpf, onlyDigits } from "@/shared/cpf";
import { CPF_HASH_CONTEXT } from "../users/cpf-hash";

const { profiles } = schema;

/**
 * Regra do titular: todo banco conectado pelo Open Finance precisa estar no CPF da conta. Chamar
 * quando a Malvo avisar que o item ficou pronto (E01), ANTES de gravar a conexão:
 * - CPF diferente, CNPJ ou titular sem documento: desfaz a autorização na Malvo e recusa
 *   (`CPF_MISMATCH`); nada do banco é guardado;
 * - conta ainda sem CPF: desfaz e recusa (`CPF_REQUIRED`), porque não há com o que comparar;
 * - igual: marca o CPF da conta como confirmado pelo banco (`profiles.cpf_verified_at`, só na
 *   primeira vez).
 * A comparação usa o índice cego (o CPF da conta nunca é decifrado aqui).
 */
@Injectable()
export class HolderCpfService {
  private readonly logger = new Logger(HolderCpfService.name);

  constructor(
    private readonly malvo: MalvoClient,
    private readonly crypto: CryptoService,
  ) {}

  async assertSameHolder(db: DbExecutor, userId: string, itemId: string): Promise<void> {
    const [profile] = await db
      .select({ cpfHash: profiles.cpfHash })
      .from(profiles)
      .where(eq(profiles.userId, userId));
    if (!profile?.cpfHash) {
      await this.revoke(userId, itemId);
      throw AppException.cpfRequired();
    }

    const { document } = await this.malvo.getItemIdentity(itemId);
    const digits = onlyDigits(document ?? "");
    const same =
      isValidCpf(digits) && this.crypto.blindIndex(digits, CPF_HASH_CONTEXT) === profile.cpfHash;
    if (!same) {
      await this.revoke(userId, itemId);
      throw AppException.cpfMismatch();
    }

    await db
      .update(profiles)
      .set({ cpfVerifiedAt: sql`coalesce(${profiles.cpfVerifiedAt}, now())` })
      .where(eq(profiles.userId, userId));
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
