/**
 * CSV que abre certo no Excel em pt-BR: UTF-8 com BOM, `;` como separador, CRLF e valores em
 * reais com vírgula ("1234,56", sem separador de milhar). Texto que vem de fora (descrição do
 * extrato) não pode virar fórmula: célula de texto que começa com `=`, `+`, `-` ou `@` ganha um
 * apóstrofo na frente. TS puro, sem Nest.
 */

export type CsvKind = "text" | "value";

export interface CsvColumn {
  header: string;
  /** `text`: protegido contra fórmula. `value`: número, data ou valor já formatado. */
  kind: CsvKind;
}

export type CsvCell = string | number | null;

const BOM = "﻿";
const FORMULA_START = /^[=+\-@\t\r]/;

/** Centavos → "1234,56" (negativo com "-"). */
export function reais(cents: number): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** "12.34" → "12,34"; `null` fica vazio. */
export const decimalComma = (value: string | null): string | null =>
  value === null ? null : value.replace(".", ",");

/** "2026-10-23" → "23/10/2026". */
export const brDate = (day: string): string =>
  `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

function cell(value: CsvCell, kind: CsvKind): string {
  if (value === null) return "";
  let text = String(value);
  if (kind === "text" && FORMULA_START.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(columns: CsvColumn[], rows: CsvCell[][]): Buffer {
  const lines = [
    columns.map((column) => cell(column.header, "value")).join(";"),
    ...rows.map((row) =>
      columns.map((column, index) => cell(row[index] ?? null, column.kind)).join(";"),
    ),
  ];
  return Buffer.from(`${BOM}${lines.join("\r\n")}\r\n`, "utf8");
}
