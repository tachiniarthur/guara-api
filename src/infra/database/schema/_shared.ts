/**
 * Peças comuns às tabelas de usuário. Imports relativos de propósito: o drizzle-kit carrega
 * estes arquivos fora do Nest, sem o alias `@/`.
 */
import { type SQL, sql } from "drizzle-orm";
import { type AnyPgColumn, pgPolicy, pgRole, pgSchema, timestamp, uuid } from "drizzle-orm/pg-core";

/*
 * Referências ao que o Supabase já cria. Equivalem às de `drizzle-orm/supabase`, que não dá para
 * importar em CommonJS (os tipos .d.cts dele apontam para os .d.ts ESM e quebram o typecheck).
 * Não são exportadas pelo index do schema, então o drizzle-kit não tenta criá-las.
 */
const authUsers = pgSchema("auth").table("users", { id: uuid("id").primaryKey() });
export const authenticatedRole = pgRole("authenticated").existing();
/** `(select auth.uid())`: o select faz o Postgres avaliar uma vez por consulta, não por linha. */
const authUid = sql`(select auth.uid())`;

/** `created_at` e `updated_at` em timestamptz. O `updated_at` é mantido por trigger no banco. */
export const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
};

/**
 * Só `created_at`, para tabelas que só recebem inserções (eventos, snapshots, entregas). A
 * tabela precisa entrar em `UPDATED_AT_EXEMPT` no teste de saúde do schema, com justificativa.
 */
export const createdAtOnly = { createdAt: timestamps.createdAt };

/** `user_id` referenciando `auth.users`, apagado em cascata junto com a conta. */
export const userIdColumn = () =>
  uuid("user_id")
    .notNull()
    .references(() => authUsers.id, { onDelete: "cascade" });

/**
 * As quatro policies padrão de tabela de usuário: o papel `authenticated` só enxerga e altera
 * as próprias linhas (`user_id = auth.uid()`). Usar em toda tabela que tem `user_id`.
 */
export function ownerPolicies(table: string, userId: AnyPgColumn) {
  const isOwner: SQL = sql`${userId} = ${authUid}`;
  return [
    pgPolicy(`${table}_select_own`, { for: "select", to: authenticatedRole, using: isOwner }),
    pgPolicy(`${table}_insert_own`, { for: "insert", to: authenticatedRole, withCheck: isOwner }),
    pgPolicy(`${table}_update_own`, {
      for: "update",
      to: authenticatedRole,
      using: isOwner,
      withCheck: isOwner,
    }),
    pgPolicy(`${table}_delete_own`, { for: "delete", to: authenticatedRole, using: isOwner }),
  ];
}

/**
 * Leitura liberada para `authenticated` em tabela global (sem `user_id`, ex.: catálogo de
 * ativos). Sem ela, a consulta pelo `withUser()` volta vazia sem erro. A escrita fica só com o
 * worker: na migração, dê apenas `GRANT SELECT` para `authenticated`.
 */
export function globalReadPolicy(table: string) {
  return pgPolicy(`${table}_select_all`, {
    for: "select",
    to: authenticatedRole,
    using: sql`true`,
  });
}

/**
 * Policy RESTRITIVA (soma-se às de dono com AND) para tabela filha: na inserção e na alteração,
 * a linha só vale se o pai referenciado também for do usuário. Sem ela, a FK aceita apontar
 * para o pai de outra conta (a checagem de FK não passa pelo RLS). Use em toda tabela de
 * usuário com FK para outra tabela de usuário que `authenticated` possa inserir.
 */
export function ownedParentPolicies(
  table: string,
  parentId: AnyPgColumn,
  parent: { table: string; id: string; userId: string },
) {
  const parentIsOwn: SQL = sql`exists (select 1 from ${sql.raw(`public.${parent.table}`)} p where p.${sql.raw(parent.id)} = ${parentId} and p.${sql.raw(parent.userId)} = ${authUid})`;
  return [
    pgPolicy(`${table}_insert_parent_own`, {
      as: "restrictive",
      for: "insert",
      to: authenticatedRole,
      withCheck: parentIsOwn,
    }),
    pgPolicy(`${table}_update_parent_own`, {
      as: "restrictive",
      for: "update",
      to: authenticatedRole,
      withCheck: parentIsOwn,
    }),
  ];
}
