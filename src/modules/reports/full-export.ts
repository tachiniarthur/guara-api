import { Injectable } from "@nestjs/common";
import { type Column, eq, getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { type DbExecutor, schema } from "@/infra/database";

/** Colunas que não saem na cópia: segredos técnicos que não são dado pessoal do usuário. */
const OMIT_COLUMNS: Record<string, readonly string[]> = {
  user_devices: ["expoPushToken"],
};

export interface FullExport {
  exportedAt: string;
  notes: string;
  /** Uma lista de linhas por tabela, em ordem de nome. */
  tables: Record<string, Array<Record<string, unknown>>>;
}

/**
 * Cópia completa dos dados do usuário (portabilidade da LGPD): toda tabela do schema que tem
 * `user_id`, sem a própria coluna e sem os segredos técnicos. Lê pela conexão de serviço, com
 * `where user_id = $1` em toda consulta; tabela nova com `user_id` entra sozinha.
 */
@Injectable()
export class FullExportBuilder {
  async build(db: DbExecutor, userId: string, now: Date): Promise<FullExport> {
    const tables: FullExport["tables"] = {};
    const values: unknown[] = Object.values(schema);
    const userTables = values
      .filter((value): value is PgTable => is(value, PgTable))
      .filter((table) => "userId" in getTableColumns(table))
      .sort((a, b) => getTableName(a).localeCompare(getTableName(b)));
    for (const table of userTables) {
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
      tables,
    };
  }
}
