import { Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { profiles } = schema;

export type ProfileRow = typeof profiles.$inferSelect;
export interface ProfilePatch {
  displayName?: string | null;
  avatarUrl?: string | null;
  cpfEncrypted?: string | null;
  cpfHash?: string | null;
  phone?: string | null;
}

/**
 * SQL de perfis. Todo método recebe o executor (transação do `withUser()`) e filtra por
 * `userId` explicitamente, além do RLS.
 */
@Injectable()
export class UsersRepository {
  async findProfile(db: DbExecutor, userId: string): Promise<ProfileRow | null> {
    const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
    return row ?? null;
  }

  /** Cria o perfil vazio se ainda não existir (seguro contra chamadas simultâneas). */
  async createProfileIfMissing(db: DbExecutor, userId: string): Promise<void> {
    await db.insert(profiles).values({ userId }).onConflictDoNothing({ target: profiles.userId });
  }

  async updateProfile(
    db: DbExecutor,
    userId: string,
    patch: ProfilePatch,
  ): Promise<ProfileRow | null> {
    const [row] = await db
      .update(profiles)
      .set(patch)
      .where(eq(profiles.userId, userId))
      .returning();
    return row ?? null;
  }
}
