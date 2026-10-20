import type { z } from "zod";
import { AppException, ErrorCode } from "@/common/errors";
import type { CursorPage } from "@/shared/schemas";

/** Codifica a posição da última linha (ex.: `{ createdAt, id }`) num cursor opaco base64url. */
export function encodeCursor(position: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(position), "utf8").toString("base64url");
}

/** Decodifica e valida o cursor. Cursor adulterado ou de outro endpoint vira VALIDATION_ERROR. */
export function decodeCursor<T extends z.ZodType>(cursor: string, schema: T): z.output<T> {
  try {
    const parsed = schema.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    if (parsed.success) return parsed.data;
  } catch {
    // cai no erro abaixo
  }
  throw new AppException(ErrorCode.VALIDATION_ERROR, "Cursor de paginação inválido.", {
    issues: [{ path: "cursor", code: "invalid_cursor", message: "cursor inválido" }],
  });
}

/**
 * Monta a página a partir de uma consulta que buscou `limit + 1` linhas, ordenada de forma
 * estável (ex.: `created_at desc, id desc`). A linha extra só indica que existe próxima página.
 *
 * Cursor com timestamp: o `Date` do JS tem milissegundos e o Postgres, microssegundos. Ordene e
 * compare por `date_trunc('milliseconds', created_at)` e passe o cursor como texto ISO com
 * `::timestamptz`; senão linhas do mesmo instante (mesma transação) são puladas. Exemplo em
 * `modules/notifications/inbox.repository.ts`.
 */
export function toCursorPage<Row, Item = Row>(
  rows: Row[],
  limit: number,
  cursorOf: (row: Row) => Record<string, unknown>,
  map: (row: Row) => Item = (row) => row as unknown as Item,
): CursorPage<Item> {
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page.at(-1);
  return {
    data: page.map(map),
    nextCursor: hasMore && last !== undefined ? encodeCursor(cursorOf(last)) : null,
  };
}
