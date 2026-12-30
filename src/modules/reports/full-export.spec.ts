import { getTableColumns, getTableName } from "drizzle-orm";
import { OMIT_COLUMNS, listUserTables } from "./full-export";

/** Nomes que indicam segredo ou identificador interno. */
const SENSITIVE =
  /encrypted|hash|secret|password|token$|^provider\w*(id|ref)$|^externalId$|storagePath/i;

describe("cópia dos dados", () => {
  it("nenhum segredo ou identificador interno sai: coluna nova assim precisa entrar na lista", () => {
    const leaking = listUserTables().flatMap((table) => {
      const name = getTableName(table);
      return Object.keys(getTableColumns(table))
        .filter((column) => SENSITIVE.test(column) && !OMIT_COLUMNS[name]?.includes(column))
        .map((column) => `${name}.${column}`);
    });
    expect(leaking).toEqual([]);
  });

  it("a lista só cita colunas que existem", () => {
    const columns = new Map(
      listUserTables().map((table) => [getTableName(table), Object.keys(getTableColumns(table))]),
    );
    for (const [name, omitted] of Object.entries(OMIT_COLUMNS)) {
      expect(columns.get(name)).toEqual(expect.arrayContaining([...omitted]));
    }
  });
});
