import { Injectable } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { profiles } = schema;

export type ProfileRow = typeof profiles.$inferSelect;
export interface ProfilePatch {
  displayName?: string | null;
  avatarUrl?: string | null;
  phone?: string | null;
}

export interface EmailAccount {
  /** Meios de entrada como o Supabase os guarda ("email", "google"...); vazio sem conta. */
  providers: string[];
  hasPassword: boolean;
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

  /** Grava o CPF só se a conta ainda não tem um; `null` quando já tinha. */
  async setCpfIfMissing(
    db: DbExecutor,
    userId: string,
    cpf: { cpfEncrypted: string; cpfHash: string },
  ): Promise<ProfileRow | null> {
    const [row] = await db
      .update(profiles)
      .set(cpf)
      .where(and(eq(profiles.userId, userId), isNull(profiles.cpfHash)))
      .returning();
    return row ?? null;
  }

  /** Marca o CPF como confirmado (na primeira vez). `false` se a conta não tem este CPF. */
  async markCpfVerified(db: DbExecutor, userId: string, cpfHash: string): Promise<boolean> {
    const rows = await db
      .update(profiles)
      .set({ cpfVerifiedAt: sql`coalesce(${profiles.cpfVerifiedAt}, now())` })
      .where(and(eq(profiles.userId, userId), eq(profiles.cpfHash, cpfHash)))
      .returning({ userId: profiles.userId });
    return rows.length > 0;
  }

  // As consultas abaixo olham todas as contas pelas funções do banco liberadas para a API
  // (migrações 0027 a 0031): são das rotas públicas e rodam em `Database.asApi()`.

  async findEmailAccount(db: DbExecutor, email: string): Promise<EmailAccount> {
    const [row] = await db.execute<{ providers: string[] | null; has_password: boolean }>(
      sql`select public.auth_email_providers(${email}) as providers,
        public.auth_email_has_password(${email}) as has_password`,
    );
    return { providers: row?.providers ?? [], hasPassword: row?.has_password === true };
  }

  async isCpfRegistered(db: DbExecutor, cpfHash: string): Promise<boolean> {
    const [row] = await db.execute<{ taken: boolean }>(
      sql`select public.cpf_registered(${cpfHash}) as taken`,
    );
    return row?.taken === true;
  }

  /** E-mail da conta que tem este CPF, para o login por CPF. */
  async findLoginEmailByCpf(db: DbExecutor, cpfHash: string): Promise<string | null> {
    const [row] = await db.execute<{ email: string | null }>(
      sql`select public.login_email_by_cpf(${cpfHash}) as email`,
    );
    return row?.email ?? null;
  }
}
