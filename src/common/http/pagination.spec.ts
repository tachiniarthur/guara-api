import { z } from "zod";
import { AppException, ErrorCode } from "@/common/errors";
import { cursorPaginationQuerySchema } from "@/shared/schemas";
import { decodeCursor, encodeCursor, toCursorPage } from "./pagination";

const positionSchema = z.object({ createdAt: z.iso.datetime(), id: z.uuid() });

describe("paginação por cursor", () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    createdAt: `2026-10-0${i + 1}T00:00:00.000Z`,
  }));
  const cursorOf = (row: (typeof rows)[number]) => ({ createdAt: row.createdAt, id: row.id });

  it("devolve nextCursor quando há mais linhas que o limite", () => {
    const page = toCursorPage(rows, 4, cursorOf);
    expect(page.data).toHaveLength(4);
    expect(decodeCursor(page.nextCursor!, positionSchema)).toEqual(cursorOf(rows[3]!));
  });

  it("devolve nextCursor null na última página", () => {
    expect(toCursorPage(rows, 5, cursorOf).nextCursor).toBeNull();
    expect(toCursorPage([], 5, cursorOf)).toEqual({ data: [], nextCursor: null });
  });

  it("aplica o mapeamento", () => {
    expect(toCursorPage(rows, 1, cursorOf, (row) => row.id).data).toEqual([rows[0]!.id]);
  });

  it.each(["@@@", encodeCursor({ outro: 1 }), Buffer.from("não json").toString("base64url")])(
    "rejeita cursor inválido %p",
    (cursor) => {
      try {
        decodeCursor(cursor, positionSchema);
        throw new Error("deveria lançar");
      } catch (error) {
        expect(error).toBeInstanceOf(AppException);
        expect((error as AppException).code).toBe(ErrorCode.VALIDATION_ERROR);
      }
    },
  );

  it("schema da query aplica padrão e limites", () => {
    expect(cursorPaginationQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(cursorPaginationQuerySchema.parse({ limit: "50" }).limit).toBe(50);
    expect(cursorPaginationQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(cursorPaginationQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
  });
});
