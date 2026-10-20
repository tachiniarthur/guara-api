/**
 * Rede de segurança do passo manual das migrações: o drizzle-kit gera tabela, RLS e policies,
 * mas o trigger de `updated_at` e os grants do papel `authenticated` são escritos à mão. Este
 * teste lê o `pg_catalog` e falha apontando a tabela e a regra que ficou faltando.
 *
 * Regras:
 * - toda tabela do `public` tem RLS;
 * - tabela com `user_id` tem as 4 policies de dono (`ownerPolicies()`);
 * - tabela global (sem `user_id`) tem policy de SELECT para `authenticated`
 *   (`globalReadPolicy()`), senão o `withUser()` lê vazio sem erro, e `authenticated` não tem
 *   INSERT/UPDATE/DELETE nela (só o worker escreve);
 * - toda tabela tem o trigger de `updated_at`, menos as de `UPDATED_AT_EXEMPT`;
 * - `authenticated` nunca tem TRUNCATE, REFERENCES nem TRIGGER;
 * - função `security definer` do `public` tem `search_path` fixo e `anon` não executa.
 */
import postgres from "postgres";

/**
 * Tabelas que só recebem inserções e por isso não têm `updated_at` nem trigger. Cada entrada
 * precisa de uma justificativa: a linha nunca é alterada depois de gravada.
 */
const UPDATED_AT_EXEMPT: Record<string, string> = {
  investor_profile_assessments:
    "histórico de suitability: refazer o questionário grava uma linha nova; authenticated só tem SELECT e INSERT",
  investment_movements:
    "evento de aporte/resgate: corrigir a posição é um PATCH nela, não no evento; authenticated só tem SELECT e INSERT",
  portfolio_snapshots:
    "foto diária do patrimônio gravada pelo worker uma vez por dia (on conflict do nothing); authenticated só tem SELECT",
};

type Executor = postgres.Sql | postgres.TransactionSql;

interface TableHealth {
  name: string;
  rls: boolean;
  hasUserId: boolean;
  missingOwnerPolicies: string[];
  hasGlobalReadPolicy: boolean;
  globalWritePrivileges: string[];
  hasUpdatedAtColumn: boolean;
  hasUpdatedAtTrigger: boolean;
  forbiddenPrivileges: string[];
}

/** Expressão que `ownerPolicies()` gera, como o Postgres a devolve em `pg_get_expr`. */
const OWNER_EXPRESSION = "(user_id = ( SELECT auth.uid() AS uid))";

async function findSchemaViolations(
  sql: Executor,
  updatedAtExempt: Record<string, string> = UPDATED_AT_EXEMPT,
): Promise<{ tables: string[]; violations: string[] }> {
  const rows = await sql<TableHealth[]>`
    select
      c.relname as name,
      c.relrowsecurity as rls,
      exists (
        select 1 from pg_attribute a
        where a.attrelid = c.oid and a.attname = 'user_id' and a.attnum > 0 and not a.attisdropped
      ) as "hasUserId",
      array(
        select cmd.name
        from (values ('r', 'select'), ('a', 'insert'), ('w', 'update'), ('d', 'delete')) as cmd (code, name)
        where not exists (
          select 1 from pg_policy p
          where p.polrelid = c.oid
            and p.polcmd = cmd.code
            and p.polpermissive
            and 'authenticated'::regrole::oid = any (p.polroles)
            and (cmd.code = 'a' or pg_get_expr(p.polqual, p.polrelid) = ${OWNER_EXPRESSION})
            and (cmd.code in ('r', 'd') or pg_get_expr(p.polwithcheck, p.polrelid) = ${OWNER_EXPRESSION})
        )
      ) as "missingOwnerPolicies",
      exists (
        select 1 from pg_policy p
        where p.polrelid = c.oid
          and p.polcmd in ('r', '*')
          and p.polpermissive
          and 'authenticated'::regrole::oid = any (p.polroles)
      ) as "hasGlobalReadPolicy",
      array(
        select privilege
        from unnest(array['INSERT', 'UPDATE', 'DELETE']) as privilege
        where has_table_privilege('authenticated', c.oid, privilege)
      ) as "globalWritePrivileges",
      exists (
        select 1 from pg_attribute a
        where a.attrelid = c.oid and a.attname = 'updated_at' and a.attnum > 0 and not a.attisdropped
      ) as "hasUpdatedAtColumn",
      exists (
        select 1 from pg_trigger t
        where t.tgrelid = c.oid
          and not t.tgisinternal
          and t.tgenabled <> 'D'
          and t.tgfoid = to_regprocedure('public.set_updated_at()')
          -- tgtype: 1 = FOR EACH ROW, 2 = BEFORE, 16 = UPDATE
          and t.tgtype & 19 = 19
      ) as "hasUpdatedAtTrigger",
      array(
        select privilege
        from unnest(array['TRUNCATE', 'REFERENCES', 'TRIGGER']) as privilege
        where has_table_privilege('authenticated', c.oid, privilege)
      ) as "forbiddenPrivileges"
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
    order by c.relname
  `;

  const violations: string[] = [];
  for (const table of rows) {
    const prefix = `tabela "${table.name}"`;
    if (!table.rls) {
      violations.push(`${prefix}: RLS desabilitado (falta .enableRLS() no schema)`);
    }
    if (table.hasUserId && table.missingOwnerPolicies.length > 0) {
      violations.push(
        `${prefix}: tem user_id, mas faltam as policies de dono ` +
          `${table.missingOwnerPolicies.join(", ")} (use ownerPolicies() no schema)`,
      );
    }
    if (!table.hasUserId && !table.hasGlobalReadPolicy) {
      violations.push(
        `${prefix}: é global (sem user_id) e não tem policy de SELECT para authenticated ` +
          `(use globalReadPolicy() no schema; sem ela o withUser() lê vazio sem erro)`,
      );
    }
    if (!table.hasUserId && table.globalWritePrivileges.length > 0) {
      violations.push(
        `${prefix}: é global e o papel authenticated tem ${table.globalWritePrivileges.join(", ")} ` +
          `(só o worker escreve; revogue na migração)`,
      );
    }
    const exempt = table.name in updatedAtExempt;
    if (exempt && table.hasUpdatedAtColumn) {
      violations.push(
        `${prefix}: está em UPDATED_AT_EXEMPT, mas tem updated_at (tire da lista e crie o trigger)`,
      );
    }
    if (!exempt && !table.hasUpdatedAtTrigger) {
      violations.push(
        `${prefix}: sem o trigger BEFORE UPDATE FOR EACH ROW de public.set_updated_at() ` +
          `(acrescente à mão na migração)`,
      );
    }
    if (table.forbiddenPrivileges.length > 0) {
      violations.push(
        `${prefix}: o papel authenticated tem ${table.forbiddenPrivileges.join(", ")} ` +
          `(revogue na migração; TRUNCATE ignora o RLS)`,
      );
    }
  }
  const definers = await sql<{ name: string; fixedSearchPath: boolean; anonCanExecute: boolean }[]>`
    select
      p.oid::regprocedure::text as name,
      exists (select 1 from unnest(coalesce(p.proconfig, '{}')) as setting where setting like 'search_path=%')
        as "fixedSearchPath",
      has_function_privilege('anon', p.oid, 'EXECUTE') as "anonCanExecute"
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef
    order by 1
  `;
  for (const fn of definers) {
    if (!fn.fixedSearchPath) {
      violations.push(
        `função "${fn.name}": security definer sem search_path fixo (SET search_path = '')`,
      );
    }
    if (fn.anonCanExecute) {
      violations.push(
        `função "${fn.name}": security definer executável por anon (revogue de PUBLIC e anon)`,
      );
    }
  }

  const tables = rows.map((row) => row.name);
  for (const name of Object.keys(updatedAtExempt)) {
    if (!tables.includes(name)) {
      violations.push(`UPDATED_AT_EXEMPT cita "${name}", que não existe no public (tire da lista)`);
    }
  }
  return { tables, violations };
}

class Rollback extends Error {}

/** Roda `fn` numa transação que sempre é desfeita (as tabelas de teste não sobram). */
async function inRolledBackTransaction<T>(
  sql: postgres.Sql,
  fn: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  await sql
    .begin(async (tx) => {
      result = await fn(tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
  return result as T;
}

describe("saúde do schema public (e2e)", () => {
  const sql = postgres(process.env.DATABASE_SERVICE_URL || process.env.DATABASE_URL!, {
    max: 1,
    onnotice: () => undefined,
  });

  afterAll(async () => {
    await sql.end();
  });

  it("toda tabela tem RLS, policies, trigger de updated_at e grants mínimos", async () => {
    const { tables, violations } = await findSchemaViolations(sql);
    expect(tables).toEqual(
      expect.arrayContaining(["profiles", "user_devices", "notification_settings"]),
    );
    expect(violations).toEqual([]);
  });

  it("aponta tabela e regra quando o passo manual é esquecido", async () => {
    const found = await inRolledBackTransaction(sql, async (tx) => {
      await tx`create table public.e2e_forgotten (id uuid primary key, user_id uuid, updated_at timestamptz)`;
      await tx`grant all on table public.e2e_forgotten to authenticated`;
      await tx`
        create policy e2e_forgotten_select_own on public.e2e_forgotten for select
        to authenticated using (user_id = (select auth.uid()))
      `;
      return (await findSchemaViolations(tx)).violations;
    });

    expect(found).toEqual([
      'tabela "e2e_forgotten": RLS desabilitado (falta .enableRLS() no schema)',
      'tabela "e2e_forgotten": tem user_id, mas faltam as policies de dono insert, update, delete (use ownerPolicies() no schema)',
      'tabela "e2e_forgotten": sem o trigger BEFORE UPDATE FOR EACH ROW de public.set_updated_at() (acrescente à mão na migração)',
      'tabela "e2e_forgotten": o papel authenticated tem TRUNCATE, REFERENCES, TRIGGER (revogue na migração; TRUNCATE ignora o RLS)',
    ]);
  });
  it("aponta tabela global sem policy de leitura ou com escrita para authenticated", async () => {
    const found = await inRolledBackTransaction(sql, async (tx) => {
      await tx`create table public.e2e_global (id text primary key, updated_at timestamptz)`;
      await tx`alter table public.e2e_global enable row level security`;
      await tx`
        create trigger e2e_global_set_updated_at before update on public.e2e_global
        for each row execute function public.set_updated_at()
      `;
      await tx`revoke all on table public.e2e_global from authenticated`;
      await tx`grant select, insert, update on table public.e2e_global to authenticated`;
      return (await findSchemaViolations(tx)).violations;
    });

    expect(found).toEqual([
      'tabela "e2e_global": é global (sem user_id) e não tem policy de SELECT para authenticated (use globalReadPolicy() no schema; sem ela o withUser() lê vazio sem erro)',
      'tabela "e2e_global": é global e o papel authenticated tem INSERT, UPDATE (só o worker escreve; revogue na migração)',
    ]);
  });

  it("aceita tabela só de inserção listada nas exceções e pega exceção errada ou velha", async () => {
    const found = await inRolledBackTransaction(sql, async (tx) => {
      await tx`create table public.e2e_events (id uuid primary key, user_id uuid, created_at timestamptz)`;
      await tx`create table public.e2e_mutable (id uuid primary key, user_id uuid, updated_at timestamptz)`;
      for (const table of ["e2e_events", "e2e_mutable"]) {
        await tx`alter table ${tx(table)} enable row level security`;
        await tx`revoke all on table ${tx(table)} from authenticated`;
        for (const [command, clause] of [
          ["select", "using"],
          ["insert", "with check"],
          ["delete", "using"],
        ] as const) {
          await tx.unsafe(
            `create policy ${table}_${command}_own on public.${table} for ${command} ` +
              `to authenticated ${clause} (user_id = (select auth.uid()))`,
          );
        }
        await tx.unsafe(
          `create policy ${table}_update_own on public.${table} for update to authenticated ` +
            `using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))`,
        );
      }
      const exempt = {
        ...UPDATED_AT_EXEMPT,
        e2e_events: "só inserções",
        e2e_mutable: "exceção errada: a tabela tem updated_at",
        e2e_gone: "exceção velha",
      };
      return (await findSchemaViolations(tx, exempt)).violations;
    });

    expect(found).toEqual([
      'tabela "e2e_mutable": está em UPDATED_AT_EXEMPT, mas tem updated_at (tire da lista e crie o trigger)',
      'UPDATED_AT_EXEMPT cita "e2e_gone", que não existe no public (tire da lista)',
    ]);
  });
  it("aponta função security definer sem search_path fixo ou aberta para anon", async () => {
    const found = await inRolledBackTransaction(sql, async (tx) => {
      await tx`
        create function public.e2e_definer() returns integer language sql security definer
        as 'select 1'
      `;
      return (await findSchemaViolations(tx)).violations;
    });

    expect(found).toEqual([
      `função "e2e_definer()": security definer sem search_path fixo (SET search_path = '')`,
      'função "e2e_definer()": security definer executável por anon (revogue de PUBLIC e anon)',
    ]);
  });
});
