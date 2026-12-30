import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { type DbExecutor } from "@/infra/database";

/** SQL das contas do Supabase Auth no worker (conexão de serviço). */
@Injectable()
export class AccountsRepository {
  /** Cadastros sem e-mail confirmado há mais de `maxAgeDays` (função da migração 0033). */
  async listStaleUnconfirmed(db: DbExecutor, maxAgeDays: number, limit: number): Promise<string[]> {
    const rows = await db.execute<{ id: string }>(
      sql`select id from public.stale_unconfirmed_users(${maxAgeDays}, ${limit})`,
    );
    return rows.map((row) => row.id);
  }
}
