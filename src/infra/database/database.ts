import { Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { type PostgresJsDatabase, drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { AppConfig, type Env } from "@/config";
import * as schema from "./schema";

type Schema = typeof schema;
export type Db = PostgresJsDatabase<Schema>;
/** Transação aberta pelo `withUser()` ou pelo `ServiceDatabase.db.transaction()`. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Qualquer coisa que executa SQL: use nos repositories. */
export type DbExecutor = Db | Tx;

/**
 * O pooler em modo transação (Supavisor/PgBouncer, porta 6543) troca de conexão do Postgres a
 * cada transação, então um prepared statement criado numa não existe na próxima. Nesse modo o
 * postgres-js manda as queries sem nome (`prepare: false`).
 *
 * O pooler também não aceita pipelining, e o postgres-js não deixa desligá-lo: quando o pool
 * está cheio, ele enfileira na mesma conexão as queries soltas SEM parâmetros (as com parâmetro
 * esperam a resposta), e o Supavisor trava. Por isso, fora de transação, nada de SQL sem
 * parâmetros: use `db.transaction()`. O `withUser()` e o `ping()` já fazem isso.
 */
function createClient(url: string, max: number, poolMode: Env["DATABASE_POOL_MODE"]) {
  return postgres(url, {
    max,
    ssl: requiresTls(url) ? "require" : false,
    prepare: poolMode === "session",
    idle_timeout: 20,
    connect_timeout: 10,
  });
}

const LOCAL_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Fora da máquina local, a conexão é sempre cifrada (o postgres-js, sozinho, aceita sem TLS). */
export const requiresTls = (url: string): boolean => !LOCAL_HOSTS.has(new URL(url).hostname);

/**
 * Banco para o processo HTTP. Todo acesso a dados de usuário passa por `withUser()`, para que
 * o RLS do Postgres valha também dentro da API (defesa em profundidade além do filtro por
 * `user_id` que todo repository faz).
 */
@Injectable()
export class Database implements OnApplicationShutdown {
  private readonly client: postgres.Sql;
  private readonly db: Db;

  constructor(config: AppConfig) {
    this.client = createClient(config.get("DATABASE_URL"), 10, config.get("DATABASE_POOL_MODE"));
    this.db = drizzle(this.client, { schema });
  }

  /**
   * Abre uma transação, troca o papel para `guara_api` (o papel próprio da API, criado na
   * migração `0009_api_role`) e grava as claims do usuário em `request.jwt.claims`. Dentro de
   * `fn`, `auth.uid()` devolve `userId` e as policies de RLS se aplicam. As duas configurações são locais à transação (somem no commit/rollback), então
   * a conexão volta limpa para o pool. Por não depender de estado de sessão, funciona também
   * atrás do pooler em modo transação (`DATABASE_POOL_MODE=transaction`).
   */
  async withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    const claims = JSON.stringify({ sub: userId, role: "authenticated" });
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`set local role guara_api`);
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      return fn(tx);
    });
  }

  /**
   * Transação com o papel `guara_api` e SEM usuário (rotas públicas): o RLS não deixa ler nenhuma
   * linha de usuário, só chamar as funções liberadas para o papel (ex.: `auth_email_providers`).
   */
  async asApi<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`set local role guara_api`);
      return fn(tx);
    });
  }

  /** `select 1` para o health check. Não lê dado de usuário. Em transação: veja `createClient`. */
  async ping(): Promise<void> {
    await this.db.transaction((tx) => tx.execute(sql`select 1`));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.end({ timeout: 5 });
  }
}

/**
 * Banco para os workers (filas, jobs agendados, webhooks).
 *
 * ATENÇÃO: esta conexão usa o papel do dono do banco e IGNORA o RLS. Não existe usuário de
 * sessão num job, então quem usa este client é responsável por filtrar por `user_id` em TODA
 * consulta (`where user_id = $1`). Nunca use no processo HTTP para atender requisição de
 * usuário; lá o caminho é `Database.withUser()`.
 *
 * Com `DATABASE_POOL_MODE=transaction`, SQL sem parâmetros só dentro de `db.transaction()`
 * (veja `createClient`).
 */
@Injectable()
export class ServiceDatabase implements OnApplicationShutdown {
  private readonly client: postgres.Sql;
  readonly db: Db;

  constructor(config: AppConfig) {
    this.client = createClient(
      config.get("DATABASE_SERVICE_URL"),
      5,
      config.get("DATABASE_POOL_MODE"),
    );
    this.db = drizzle(this.client, { schema });
  }

  async ping(): Promise<void> {
    await this.db.transaction((tx) => tx.execute(sql`select 1`));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.end({ timeout: 5 });
  }
}
