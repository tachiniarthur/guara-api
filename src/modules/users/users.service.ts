import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { CryptoService } from "@/infra/crypto";
import { Database, type Tx, isUniqueViolation } from "@/infra/database";
import { isValidCpf, maskCpf, onlyDigits } from "@/shared/cpf";
import type { MeResponse, SetCpfRequest, UpdateMeRequest } from "@/shared/schemas";
import { CPF_HASH_CONTEXT, cpfAad } from "./cpf-hash";
import { type ProfileRow, UsersRepository } from "./users.repository";

const CPF_UNIQUE_INDEX = "profiles_cpf_hash_key";

/** Regras do usuário. É a única peça deste módulo que outros módulos podem importar. */
@Injectable()
export class UsersService {
  constructor(
    private readonly database: Database,
    private readonly users: UsersRepository,
    private readonly crypto: CryptoService,
  ) {}

  /** Devolve o perfil, criando-o na primeira chamada. */
  getMe(userId: string): Promise<MeResponse> {
    return this.database.withUser(userId, async (tx) =>
      this.toMe(await this.ensureProfile(tx, userId)),
    );
  }

  /**
   * Grava o CPF da conta (cifrado, com índice cego). Informar de novo o mesmo CPF não muda nada;
   * outro CPF numa conta que já tem um é recusado, e um CPF de outra conta é `CPF_ALREADY_REGISTERED`.
   */
  async setCpf(userId: string, input: SetCpfRequest): Promise<MeResponse> {
    const hash = this.crypto.blindIndex(input.cpf, CPF_HASH_CONTEXT);
    try {
      return await this.database.withUser(userId, async (tx) => {
        const profile = await this.ensureProfile(tx, userId);
        if (profile.cpfHash === hash) return this.toMe(profile);
        // Confere e grava na mesma instrução: dois pedidos juntos não trocam o CPF um do outro.
        const updated = await this.users.setCpfIfMissing(tx, userId, {
          cpfEncrypted: this.crypto.encrypt(input.cpf, cpfAad(userId)),
          cpfHash: hash,
        });
        if (updated) return this.toMe(updated);
        const current = await this.users.findProfile(tx, userId);
        if (current?.cpfHash === hash) return this.toMe(current);
        throw AppException.conflict("O CPF da conta já foi informado e não pode ser alterado.");
      });
    } catch (error) {
      if (isUniqueViolation(error, CPF_UNIQUE_INDEX)) throw AppException.cpfAlreadyRegistered();
      throw error;
    }
  }

  updateMe(userId: string, input: UpdateMeRequest): Promise<MeResponse> {
    return this.database.withUser(userId, async (tx) => {
      await this.ensureProfile(tx, userId);
      const updated = await this.users.updateProfile(tx, userId, {
        displayName: input.displayName,
        avatarUrl: input.avatarUrl,
        phone: input.phone,
      });
      if (!updated) throw AppException.notFound();
      return this.toMe(updated);
    });
  }

  /** CPF da conta, legível: só para a cópia dos dados que a própria pessoa pede. */
  async cpfOf(userId: string): Promise<string | null> {
    const profile = await this.findProfile(userId);
    return profile && this.decryptCpf(profile);
  }

  async hasCpf(userId: string): Promise<boolean> {
    return (await this.findProfile(userId))?.cpfHash != null;
  }

  /**
   * Confere um documento informado pelo banco com o CPF da conta (pelo índice cego, sem decifrar)
   * e, se for o mesmo, marca o CPF como confirmado. `false` = outro titular.
   */
  async confirmCpf(userId: string, document: string | null): Promise<boolean> {
    const digits = onlyDigits(document ?? "");
    if (!isValidCpf(digits)) return false;
    const hash = this.crypto.blindIndex(digits, CPF_HASH_CONTEXT);
    return this.database.withUser(userId, (tx) => this.users.markCpfVerified(tx, userId, hash));
  }

  private findProfile(userId: string): Promise<ProfileRow | null> {
    return this.database.withUser(userId, (tx) => this.users.findProfile(tx, userId));
  }

  private decryptCpf({ cpfEncrypted, userId }: ProfileRow): string | null {
    return cpfEncrypted && this.crypto.decrypt(cpfEncrypted, cpfAad(userId));
  }

  private toMe(row: ProfileRow): MeResponse {
    const cpf = this.decryptCpf(row);
    return {
      id: row.userId,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      cpfMasked: cpf && maskCpf(cpf),
      phone: row.phone,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async ensureProfile(tx: Tx, userId: string): Promise<ProfileRow> {
    const existing = await this.users.findProfile(tx, userId);
    if (existing) return existing;
    await this.users.createProfileIfMissing(tx, userId);
    const created = await this.users.findProfile(tx, userId);
    if (!created) throw AppException.notFound();
    return created;
  }
}
