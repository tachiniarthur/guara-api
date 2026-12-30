import { sql } from "drizzle-orm";
import type { DbExecutor } from "./database";

/**
 * Serializa o que o usuário faz num recurso até o fim da transação: quem confere uma contagem (ou
 * se algo já existe) antes de gravar não pode ser atropelado por um pedido simultâneo. Lock de
 * transação: seguro com o pooler em modo transação.
 */
export async function lockUserResource(
  db: DbExecutor,
  resource: string,
  userId: string,
): Promise<void> {
  await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`${resource}:${userId}`}))`);
}
