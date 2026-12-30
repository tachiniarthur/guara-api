import { Injectable } from "@nestjs/common";
import { type Column, eq, getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { type DbExecutor, schema } from "@/infra/database";

/**
 * Colunas que não saem na cópia: segredos e identificadores internos, que não dizem nada sobre a
 * pessoa. O CPF sai legível em `cpf`, no lugar da cifra e do índice.
 */
export const OMIT_COLUMNS: Record<string, readonly string[]> = {
  bank_accounts: ["providerAccountId"],
  bank_connections: ["providerItemId"],
  card_bills: ["providerBillId"],
  investment_movements: ["externalId"],
  investment_positions: ["externalId"],
  notification_deliveries: ["providerRef"],
  profiles: ["cpfEncrypted", "cpfHash"],
  report_exports: ["storagePath"],
  transactions: ["providerTransactionId", "providerCategoryId"],
  user_devices: ["expoPushToken"],
};

export interface FullExport {
  exportedAt: string;
  notes: string;
  /** CPF da conta, só dígitos; `null` se não foi informado. */
  cpf: string | null;
  /** Uma lista de linhas por tabela, em ordem de nome. */
  tables: Record<string, Array<Record<string, unknown>>>;
}

/** Tabelas com dado de uma pessoa (coluna `user_id`), em ordem de nome. */
export function listUserTables(): PgTable[] {
  const values: unknown[] = Object.values(schema);
  return values
    .filter((value): value is PgTable => is(value, PgTable))
    .filter((table) => "userId" in getTableColumns(table))
    .sort((a, b) => getTableName(a).localeCompare(getTableName(b)));
}

/**
 * Cópia completa dos dados do usuário (portabilidade da LGPD): toda tabela do schema que tem
 * `user_id`, sem a própria coluna e sem os segredos técnicos. Lê pela conexão de serviço, com
 * `where user_id = $1` em toda consulta; tabela nova com `user_id` entra sozinha.
 */
@Injectable()
export class FullExportBuilder {
  async build(
    db: DbExecutor,
    { userId, cpf, now }: { userId: string; cpf: string | null; now: Date },
  ): Promise<FullExport> {
    const tables: FullExport["tables"] = {};
    for (const table of listUserTables()) {
      const name = getTableName(table);
      const columns: Record<string, Column> = getTableColumns(table);
      const rows = await db.select().from(table).where(eq(columns.userId!, userId));
      const omit = new Set(["userId", ...(OMIT_COLUMNS[name] ?? [])]);
      tables[name] = rows.map((row) =>
        Object.fromEntries(
          Object.entries(row as Record<string, unknown>).filter(([key]) => !omit.has(key)),
        ),
      );
    }
    return {
      exportedAt: now.toISOString(),
      notes:
        "Cópia dos seus dados no Guará. Valores em centavos (campos terminados em Cents); " +
        "datas em ISO 8601 (UTC) ou dias de São Paulo (YYYY-MM-DD).",
      cpf,
      tables,
    };
  }
}
