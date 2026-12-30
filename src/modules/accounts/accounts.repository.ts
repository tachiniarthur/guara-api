import { Injectable } from "@nestjs/common";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { bankAccounts, bankConnections } = schema;

/** SQL das contas e cartões. */
@Injectable()
export class AccountsRepository {
  /** Contas e cartões das conexões não revogadas. */
  listActive(db: DbExecutor, userId: string) {
    return (
      db
        .select({
          account: bankAccounts,
          connectionStatus: bankConnections.status,
          lastSyncedAt: bankConnections.lastSyncedAt,
        })
        .from(bankAccounts)
        .innerJoin(bankConnections, eq(bankConnections.id, bankAccounts.connectionId))
        .where(and(eq(bankAccounts.userId, userId), ne(bankConnections.status, "revoked")))
        // Contas antes dos cartões; a ordem não depende do horário de criação (o sync cria várias
        // na mesma transação).
        .orderBy(
          sql`case ${bankAccounts.type} when 'checking' then 1 when 'savings' then 2 else 3 end`,
          asc(bankAccounts.name),
          asc(bankAccounts.id),
        )
    );
  }
}
