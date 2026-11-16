import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db } from "@/infra/database";

/*
 * Contas do Supabase Auth criadas e apagadas por SQL, direto em `auth.users`. É o que o
 * `pnpm db:seed:personas` usa: funciona em qualquer banco que a `DATABASE_URL` alcança, sem
 * precisar da secret key do Auth (que um banco remoto guarda fora do repositório). A conta fica
 * confirmada e entra com e-mail e senha como qualquer outra. Apagar a conta apaga em cascata
 * tudo o que é dela (toda tabela de usuário referencia `auth.users` com `on delete cascade`).
 */

export interface AuthUserRow {
  id: string;
  email: string | null;
  createdAt: string;
}

export async function listAuthUsers(db: Db): Promise<AuthUserRow[]> {
  const rows = await db.execute<{ id: string; email: string | null; created_at: Date }>(
    sql`select id, email, created_at from auth.users order by created_at`,
  );
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function findAuthUserId(db: Db, email: string): Promise<string | null> {
  const rows = await db.execute<{ id: string }>(
    sql`select id from auth.users where lower(email) = lower(${email}) limit 1`,
  );
  return rows[0]?.id ?? null;
}

/** Apaga a conta e, em cascata, os dados dela. Devolve se ela existia. */
export async function deleteAuthUser(db: Db, email: string): Promise<boolean> {
  const rows = await db.execute<{ id: string }>(
    sql`delete from auth.users where lower(email) = lower(${email}) returning id`,
  );
  return rows.length > 0;
}

/** Apaga todas as contas e, em cascata, os dados de todas. Devolve quantas eram. */
export async function deleteAllAuthUsers(db: Db): Promise<number> {
  const rows = await db.execute<{ id: string }>(sql`delete from auth.users returning id`);
  return rows.length;
}

export interface NewAuthUser {
  email: string;
  password: string;
  name: string;
}

/** Cria a conta (e-mail confirmado, entra com senha) e devolve o id. */
export async function createAuthUser(db: Db, user: NewAuthUser): Promise<string> {
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      ) values (
        '00000000-0000-0000-0000-000000000000', ${id}, 'authenticated', 'authenticated',
        ${user.email}, extensions.crypt(${user.password}, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        ${JSON.stringify({ name: user.name })}::jsonb, now(), now(), '', '', '', ''
      )
    `);
    await tx.execute(sql`
      insert into auth.identities (
        id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
      ) values (
        gen_random_uuid(), ${id}, ${id},
        ${JSON.stringify({ sub: id, email: user.email, email_verified: true, phone_verified: false })}::jsonb,
        'email', now(), now(), now()
      )
    `);
  });
  return id;
}
