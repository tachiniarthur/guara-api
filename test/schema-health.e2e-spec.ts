/**
 * Rede de segurança do passo manual das migrações: o drizzle-kit gera tabela, RLS e policies,
 * mas o trigger de `updated_at` e os grants do papel da API (`guara_api`) são escritos à mão.
 * Este teste lê o `pg_catalog` e falha apontando a tabela e a regra que ficou faltando.
 *
 * Regras:
 * - o banco só é acessado pela API, pelo papel `guara_api`: `anon`, `authenticated` e
 *   `service_role` (os papéis do PostgREST e do GraphQL) não têm nenhum privilégio em tabela,
 *   view ou sequência do `public` nem executam função dele;
 * - toda policy do `public` vale só para `guara_api` (ele herda de `authenticated` para usar o
 *   `auth.uid()`, então uma policy para `authenticated` também valeria para a API);
 * - toda tabela do `public` tem RLS;
 * - tabela com `user_id` tem as 4 policies de dono (`ownerPolicies()`) e nenhuma outra que libere
 *   linhas para `guara_api` (as policies permissivas se somam: uma `using (true)` anula as de dono);
 * - FK entre duas tabelas com `user_id` tem as policies de pai (`ownedParentPolicies()`) na escrita
 *   que `guara_api` pode fazer, menos as de `PARENT_POLICY_PENDING`;
 * - tabela global (sem `user_id`) tem policy de SELECT para `guara_api` (`globalReadPolicy()`),
 *   senão o `withUser()` lê vazio sem erro, e `guara_api` não tem INSERT/UPDATE/DELETE nela (só
 *   o worker escreve);
 * - toda tabela tem o trigger de `updated_at`, menos as de `UPDATED_AT_EXEMPT`;
 * - `guara_api` nunca tem TRUNCATE, REFERENCES, TRIGGER nem MAINTAIN;
 * - função `security definer` do `public` tem `search_path` fixo.
 */
import postgres from "postgres";

/**
 * Tabelas que só recebem inserções e por isso não têm `updated_at` nem trigger. Cada entrada
 * precisa de uma justificativa: a linha nunca é alterada depois de gravada.
 */
const UPDATED_AT_EXEMPT: Record<string, string> = {
  budget_notices:
    "aviso de teto enviado (um por teto, mês e faixa): nunca muda depois de gravado; guara_api só tem SELECT",
  investor_profile_assessments:
    "histórico de suitability: refazer o questionário grava uma linha nova; guara_api só tem SELECT e INSERT",
  investment_movements:
    "evento de aporte/resgate: corrigir a posição é um PATCH nela, não no evento; guara_api só tem SELECT e INSERT",
  goal_positions:
    "vínculo entre meta e posição: muda apagando e inserindo de novo; guara_api só tem SELECT, INSERT e DELETE",
  chat_messages:
    "mensagem do chat gravada inteira no fim da resposta (ou interrompida); some com a conversa, em cascata; guara_api só tem SELECT e INSERT",
  ai_usage:
    "registro de uma chamada ao modelo (tokens e custo); o vínculo com a conversa vira null pela FK; guara_api só tem SELECT e INSERT",
  portfolio_snapshots:
    "foto diária do patrimônio gravada pelo worker uma vez por dia (on conflict do nothing); guara_api só tem SELECT",
};

/** FKs ainda sem policy de pai, com o motivo. A lista só pode diminuir. */
const PARENT_POLICY_PENDING: Record<string, string> = {
  "transactions.bill_id":
    "nenhuma rota grava a fatura; a policy entra na migração do Open Finance (pendencias.md, API-138)",
  "unusual_transactions.notification_id":
    "só o worker grava o aviso; a API altera só a resposta da pessoa (pendencias.md, API-138)",
};

type Executor = postgres.Sql | postgres.TransactionSql;

/** Papel do `withUser()`, criado na migração `0009_api_role`. */
const API_ROLE = "guara_api";
/** Papéis que o PostgREST e o GraphQL do Supabase usam. Nada no `public` é deles. */
const DATA_API_ROLES = ["anon", "authenticated", "service_role"];

const RELATION_KINDS: Record<string, string> = {
  r: "tabela",
  p: "tabela",
  v: "view",
  m: "view materializada",
  f: "tabela externa",
  S: "sequência",
};

interface TableHealth {
  name: string;
  rls: boolean;
  hasUserId: boolean;
  missingOwnerPolicies: string[];
  openPolicies: string[];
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
            and ${API_ROLE}::regrole::oid = any (p.polroles)
            and (cmd.code = 'a' or pg_get_expr(p.polqual, p.polrelid) = ${OWNER_EXPRESSION})
            and (cmd.code in ('r', 'd') or pg_get_expr(p.polwithcheck, p.polrelid) = ${OWNER_EXPRESSION})
        )
      ) as "missingOwnerPolicies",
      array(
        select p.polname::text from pg_policy p
        where p.polrelid = c.oid
          and p.polpermissive
          and ${API_ROLE}::regrole::oid = any (p.polroles)
          and (
            coalesce(pg_get_expr(p.polqual, p.polrelid), ${OWNER_EXPRESSION}) <> ${OWNER_EXPRESSION}
            or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ${OWNER_EXPRESSION}) <> ${OWNER_EXPRESSION}
          )
        order by 1
      ) as "openPolicies",
      exists (
        select 1 from pg_policy p
        where p.polrelid = c.oid
          and p.polcmd in ('r', '*')
          and p.polpermissive
          and ${API_ROLE}::regrole::oid = any (p.polroles)
      ) as "hasGlobalReadPolicy",
      array(
        select privilege
        from unnest(array['INSERT', 'UPDATE', 'DELETE']) as privilege
        where has_table_privilege(${API_ROLE}, c.oid, privilege)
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
        from unnest(array['TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']) as privilege
        where has_table_privilege(${API_ROLE}, c.oid, privilege)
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
    if (table.hasUserId && table.openPolicies.length > 0) {
      violations.push(
        `${prefix}: ${table.openPolicies.join(", ")} libera linhas de outra conta ` +
          `(as policies permissivas se somam; só ownerPolicies() em tabela com user_id)`,
      );
    }
    if (!table.hasUserId && !table.hasGlobalReadPolicy) {
      violations.push(
        `${prefix}: é global (sem user_id) e não tem policy de SELECT para guara_api ` +
          `(use globalReadPolicy() no schema; sem ela o withUser() lê vazio sem erro)`,
      );
    }
    if (!table.hasUserId && table.globalWritePrivileges.length > 0) {
      violations.push(
        `${prefix}: é global e o papel guara_api tem ${table.globalWritePrivileges.join(", ")} ` +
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
        `${prefix}: o papel guara_api tem ${table.forbiddenPrivileges.join(", ")} ` +
          `(revogue na migração; TRUNCATE ignora o RLS)`,
      );
    }
  }

  const parents = await sql<{ column: string; missing: string[] }[]>`
    select
      c.relname || '.' || a.attname as column,
      array(
        select cmd.name
        from (values ('a', 'insert'), ('w', 'update')) as cmd (code, name)
        where has_any_column_privilege(${API_ROLE}, c.oid, cmd.name)
          and not exists (
            select 1 from pg_policy p
            where p.polrelid = c.oid
              and p.polcmd = cmd.code
              and not p.polpermissive
              and ${API_ROLE}::regrole::oid = any (p.polroles)
              and pg_get_expr(p.polwithcheck, p.polrelid) like '%FROM ' || parent.relname || ' p%'
              and pg_get_expr(p.polwithcheck, p.polrelid) like '%.' || a.attname || ')%'
              and pg_get_expr(p.polwithcheck, p.polrelid) like '%auth.uid()%'
          )
      ) as missing
    from pg_constraint fk
    join pg_class c on c.oid = fk.conrelid
    join pg_class parent on parent.oid = fk.confrelid
    join pg_attribute a on a.attrelid = c.oid and a.attnum = fk.conkey[1]
    where fk.contype = 'f'
      and c.relnamespace = 'public'::regnamespace
      and parent.relnamespace = 'public'::regnamespace
      and exists (select 1 from pg_attribute u where u.attrelid = c.oid and u.attname = 'user_id')
      and exists (select 1 from pg_attribute u where u.attrelid = parent.oid and u.attname = 'user_id')
    order by 1
  `;
  for (const { column, missing } of parents) {
    if (missing.length === 0 || column in PARENT_POLICY_PENDING) continue;
    violations.push(
      `coluna "${column}": aceita o pai de outra conta em ${missing.join(", ")} ` +
        `(a FK não passa pelo RLS; use ownedParentPolicies() no schema)`,
    );
  }

  const policies = await sql<{ table: string; name: string; roles: string[] }[]>`
    select
      c.relname as table,
      p.polname as name,
      array(
        select case when role = 0 then 'public' else role::regrole::text end
        from unnest(p.polroles) as role
        where role <> ${API_ROLE}::regrole::oid
      ) as roles
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace
    order by 1, 2
  `;
  for (const policy of policies) {
    if (policy.roles.length > 0) {
      violations.push(
        `tabela "${policy.table}": a policy "${policy.name}" vale para ${policy.roles.join(", ")} ` +
          `(policy do public é só para guara_api; use ownerPolicies() ou globalReadPolicy())`,
      );
    }
  }

  const grants = await sql<
    { name: string; kind: string; role: string; privileges: string[]; columnPrivilege: boolean }[]
  >`
    select
      c.relname as name,
      c.relkind as kind,
      role,
      array(
        select privilege
        from unnest(
          case when c.relkind = 'S' then array['USAGE', 'SELECT', 'UPDATE']
          else array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']
          end
        ) as privilege
        where case when c.relkind = 'S' then has_sequence_privilege(role, c.oid, privilege)
          else has_table_privilege(role, c.oid, privilege) end
      ) as privileges,
      c.relkind <> 'S' and has_any_column_privilege(role, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
        as "columnPrivilege"
    from pg_class c
    cross join unnest(${DATA_API_ROLES}::text[]) as role
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    order by 1, 3
  `;
  for (const grant of grants) {
    const held =
      grant.privileges.length > 0
        ? grant.privileges.join(", ")
        : grant.columnPrivilege
          ? "privilégio por coluna"
          : null;
    if (held) {
      violations.push(
        `${RELATION_KINDS[grant.kind] ?? "relação"} "${grant.name}": o papel ${grant.role} tem ` +
          `${held} (o banco só é acessado pela API, pelo papel guara_api; revogue na migração)`,
      );
    }
  }

  const functions = await sql<
    { name: string; securityDefiner: boolean; fixedSearchPath: boolean; executors: string[] }[]
  >`
    select
      p.oid::regprocedure::text as name,
      p.prosecdef as "securityDefiner",
      exists (select 1 from unnest(coalesce(p.proconfig, '{}')) as setting where setting like 'search_path=%')
        as "fixedSearchPath",
      array(
        select role from unnest(${DATA_API_ROLES}::text[]) as role
        where has_function_privilege(role, p.oid, 'EXECUTE')
      ) as executors
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
    order by 1
  `;
  for (const fn of functions) {
    if (fn.securityDefiner && !fn.fixedSearchPath) {
      violations.push(
        `função "${fn.name}": security definer sem search_path fixo (SET search_path = '')`,
      );
    }
    if (fn.executors.length > 0) {
      violations.push(
        `função "${fn.name}": executável por ${fn.executors.join(", ")} ` +
          `(revogue de PUBLIC, anon, authenticated e service_role; dê EXECUTE só para guara_api)`,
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

/** As 4 policies de `ownerPolicies()` para `guara_api`, como o drizzle-kit as gera. */
async function createOwnerPolicies(tx: postgres.TransactionSql, table: string) {
  for (const [command, clause] of [
    ["select", "using"],
    ["insert", "with check"],
    ["delete", "using"],
  ] as const) {
    await tx.unsafe(
      `create policy ${table}_${command}_own on public.${table} for ${command} ` +
        `to guara_api ${clause} (user_id = (select auth.uid()))`,
    );
  }
  await tx.unsafe(
    `create policy ${table}_update_own on public.${table} for update to guara_api ` +
      `using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))`,
  );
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
      await tx`grant all on table public.e2e_forgotten to guara_api`;
      await tx`
        create policy e2e_forgotten_select_own on public.e2e_forgotten for select
        to guara_api using (user_id = (select auth.uid()))
      `;
      return (await findSchemaViolations(tx)).violations;
    });

    expect(found).toEqual([
      'tabela "e2e_forgotten": RLS desabilitado (falta .enableRLS() no schema)',
      'tabela "e2e_forgotten": tem user_id, mas faltam as policies de dono insert, update, delete (use ownerPolicies() no schema)',
      'tabela "e2e_forgotten": sem o trigger BEFORE UPDATE FOR EACH ROW de public.set_updated_at() (acrescente à mão na migração)',
      'tabela "e2e_forgotten": o papel guara_api tem TRUNCATE, REFERENCES, TRIGGER, MAINTAIN (revogue na migração; TRUNCATE ignora o RLS)',
    ]);
  });

  it("aponta policy que abre a tabela de usuário e FK que aceita o pai de outra conta", async () => {
    const found = await inRolledBackTransaction(sql, async (tx) => {
      await tx`create policy goals_select_all on public.goals for select to guara_api using (true)`;
      await tx`drop policy chat_messages_insert_parent_own on public.chat_messages`;
      return (await findSchemaViolations(tx)).violations;
    });

    expect(found).toEqual([
      'tabela "goals": goals_select_all libera linhas de outra conta (as policies permissivas se somam; só ownerPolicies() em tabela com user_id)',
      'coluna "chat_messages.conversation_id": aceita o pai de outra conta em insert (a FK não passa pelo RLS; use ownedParentPolicies() no schema)',
    ]);
  });

  it("aponta tabela global sem policy de leitura ou com escrita para guara_api", async () => {
    const found = await inRolledBackTransaction(sql, async (tx) => {
      await tx`create table public.e2e_global (id text primary key, updated_at timestamptz)`;
      await tx`alter table public.e2e_global enable row level security`;
      await tx`
        create trigger e2e_global_set_updated_at before update on public.e2e_global
        for each row execute function public.set_updated_at()
      `;
      await tx`grant select, insert, update on table public.e2e_global to guara_api`;
      return (await findSchemaViolations(tx)).violations;
    });

    expect(found).toEqual([
      'tabela "e2e_global": é global (sem user_id) e não tem policy de SELECT para guara_api (use globalReadPolicy() no schema; sem ela o withUser() lê vazio sem erro)',
      'tabela "e2e_global": é global e o papel guara_api tem INSERT, UPDATE (só o worker escreve; revogue na migração)',
    ]);
  });

  it("aponta privilégio dos papéis do PostgREST e policy fora do papel da API", async () => {
    const found = await inRolledBackTransaction(sql, async (tx) => {
      // Tabela de usuário correta para a API, mas aberta também para o PostgREST.
      await tx`create table public.e2e_exposed (id uuid primary key, user_id uuid, updated_at timestamptz)`;
      await tx`alter table public.e2e_exposed enable row level security`;
      await tx`
        create trigger e2e_exposed_set_updated_at before update on public.e2e_exposed
        for each row execute function public.set_updated_at()
      `;
      await tx`grant select, insert, update, delete on table public.e2e_exposed to guara_api`;
      await createOwnerPolicies(tx, "e2e_exposed");
      await tx`grant select on table public.e2e_exposed to authenticated`;
      await tx`grant select (id) on table public.e2e_exposed to anon`;
      await tx`create policy e2e_exposed_select_all on public.e2e_exposed for select to authenticated using (true)`;
      await tx`create view public.e2e_view as select 1 as one`;
      await tx`grant select on public.e2e_view to anon`;
      await tx`create sequence public.e2e_seq`;
      await tx`grant usage on sequence public.e2e_seq to service_role`;
      await tx`create function public.e2e_fn() returns integer language sql as 'select 1'`;
      await tx`grant execute on function public.e2e_fn() to authenticated, anon`;
      return (await findSchemaViolations(tx)).violations;
    });

    const fix = "(o banco só é acessado pela API, pelo papel guara_api; revogue na migração)";
    expect(found).toEqual([
      'tabela "e2e_exposed": a policy "e2e_exposed_select_all" vale para authenticated (policy do public é só para guara_api; use ownerPolicies() ou globalReadPolicy())',
      `tabela "e2e_exposed": o papel anon tem privilégio por coluna ${fix}`,
      `tabela "e2e_exposed": o papel authenticated tem SELECT ${fix}`,
      `sequência "e2e_seq": o papel service_role tem USAGE ${fix}`,
      `view "e2e_view": o papel anon tem SELECT ${fix}`,
      'função "e2e_fn()": executável por anon, authenticated (revogue de PUBLIC, anon, authenticated e service_role; dê EXECUTE só para guara_api)',
    ]);
  });

  it("objeto novo no public nasce sem privilégio para os papéis do PostgREST", async () => {
    // Default privileges da migração 0009: sem eles, o Supabase daria tudo a anon,
    // authenticated e service_role (e EXECUTE a PUBLIC) em cada objeto novo.
    const found = await inRolledBackTransaction(sql, async (tx) => {
      await tx`create table public.e2e_fresh (id bigint generated always as identity primary key)`;
      await tx`create view public.e2e_fresh_view as select 1 as one`;
      await tx`create function public.e2e_fresh_fn() returns integer language sql as 'select 1'`;
      return (await findSchemaViolations(tx)).violations;
    });

    expect(found.filter((violation) => /anon|authenticated|service_role/.test(violation))).toEqual(
      [],
    );
    // A tabela nova ainda falha nas outras regras (RLS, policy de leitura, trigger).
    expect(found.length).toBeGreaterThan(0);
  });

  it("aceita tabela só de inserção listada nas exceções e pega exceção errada ou velha", async () => {
    const found = await inRolledBackTransaction(sql, async (tx) => {
      await tx`create table public.e2e_events (id uuid primary key, user_id uuid, created_at timestamptz)`;
      await tx`create table public.e2e_mutable (id uuid primary key, user_id uuid, updated_at timestamptz)`;
      for (const table of ["e2e_events", "e2e_mutable"]) {
        await tx`alter table ${tx(table)} enable row level security`;
        await createOwnerPolicies(tx, table);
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

  it("aponta função security definer sem search_path fixo ou executável por anon", async () => {
    const found = await inRolledBackTransaction(sql, async (tx) => {
      await tx`
        create function public.e2e_definer() returns integer language sql security definer
        as 'select 1'
      `;
      await tx`grant execute on function public.e2e_definer() to anon`;
      return (await findSchemaViolations(tx)).violations;
    });

    expect(found).toEqual([
      `função "e2e_definer()": security definer sem search_path fixo (SET search_path = '')`,
      'função "e2e_definer()": executável por anon (revogue de PUBLIC, anon, authenticated e service_role; dê EXECUTE só para guara_api)',
    ]);
  });
});
