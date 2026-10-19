import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database, type Tx } from "@/infra/database";
import type { MeResponse, UpdateMeRequest } from "@/shared/schemas";
import { type ProfileRow, UsersRepository } from "./users.repository";

/** Regras do usuário. É a única peça deste módulo que outros módulos podem importar. */
@Injectable()
export class UsersService {
  constructor(
    private readonly database: Database,
    private readonly users: UsersRepository,
  ) {}

  /** Devolve o perfil, criando-o na primeira chamada. */
  getMe(userId: string): Promise<MeResponse> {
    return this.database.withUser(userId, async (tx) => toMe(await this.ensureProfile(tx, userId)));
  }

  updateMe(userId: string, input: UpdateMeRequest): Promise<MeResponse> {
    return this.database.withUser(userId, async (tx) => {
      await this.ensureProfile(tx, userId);
      const updated = await this.users.updateProfile(tx, userId, {
        displayName: input.displayName,
        avatarUrl: input.avatarUrl,
      });
      if (!updated) throw AppException.notFound();
      return toMe(updated);
    });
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

function toMe(row: ProfileRow): MeResponse {
  return {
    id: row.userId,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
