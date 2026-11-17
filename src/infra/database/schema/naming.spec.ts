/**
 * Padrão de nomes do banco (decisão de 28/10/2026): tabelas, colunas e valores gravados em inglês,
 * minúsculos e em snake_case; ids e chaves estrangeiras em `uuid`. Lê o schema do Drizzle, sem
 * banco, e falha apontando o nome fora do padrão.
 */
import { PgDialect, PgTable, getTableConfig } from "drizzle-orm/pg-core";
import * as schema from ".";

const SNAKE = /^[a-z][a-z0-9_]*$/;

/**
 * Colunas `id`/`*_id` que não são `uuid`, cada uma com o motivo: são chaves naturais (slug ou
 * código de outra fonte), não ids gerados por nós.
 */
const TEXT_IDS: Record<string, string> = {
  "categories.id": "slug da categoria ('food'), o mesmo no app e nas regras",
  "categories.parent_id": "slug da categoria pai",
  "transactions.category_id": "slug da categoria",
  "budgets.category_id": "slug da categoria",
  "category_rules.category_id": "slug da categoria",
  "subscriptions.category_id": "slug da categoria",
  "planned_expenses.category_id": "slug da categoria",
  "plan_subscriptions.plan_id": "id do plano no catálogo ('basic', 'plus', 'pro')",
  "bank_accounts.provider_account_id": "id da conta no Malvo",
  "bank_connections.provider_item_id": "id da conexão no Malvo",
  "transactions.provider_transaction_id": "id do lançamento no Malvo",
  "investment_positions.external_id": "id da posição na instituição",
  "investment_movements.external_id": "id da movimentação no Malvo",
  "card_bills.provider_bill_id": "id da fatura no Malvo",
  "transactions.provider_category_id": "id de 8 dígitos da categoria no Malvo",
  "provider_categories.provider_category_id": "id de 8 dígitos da categoria no Malvo",
  "provider_categories.parent_provider_category_id": "id de 8 dígitos da categoria pai no Malvo",
  "provider_categories.category_id": "slug da categoria do Guará",
};

/** Valores em maiúsculo de propósito: padrões externos (ISO), não nomes nossos. */
const UPPERCASE_PATTERNS = new Set(["^[A-Z]{2}$", "^[A-Z]{3}$"]);

const tables = (Object.values(schema) as unknown[])
  .filter((value): value is PgTable => value instanceof PgTable)
  .map((table) => getTableConfig(table))
  .filter((config) => (config.schema ?? "public") === "public");

const dialect = new PgDialect();

describe("padrão de nomes do banco", () => {
  it("tabelas e colunas em snake_case minúsculo", () => {
    const wrong = tables.flatMap((config) => [
      ...(SNAKE.test(config.name) ? [] : [config.name]),
      ...config.columns
        .filter((column) => !SNAKE.test(column.name))
        .map((column) => `${config.name}.${column.name}`),
    ]);
    expect(wrong).toEqual([]);
  });

  it("ids e chaves estrangeiras em uuid (menos as chaves naturais listadas)", () => {
    const wrong = tables.flatMap((config) =>
      config.columns
        .filter((column) => column.name === "id" || column.name.endsWith("_id"))
        .filter((column) => column.getSQLType() !== "uuid")
        .map((column) => `${config.name}.${column.name}`)
        .filter((name) => !(name in TEXT_IDS)),
    );
    expect(wrong).toEqual([]);
  });

  it("valores permitidos (checks) em minúsculo e snake_case", () => {
    const wrong = tables.flatMap((config) =>
      config.checks.flatMap((check) => {
        const text = dialect.sqlToQuery(check.value).sql;
        const literals = [...text.matchAll(/'([^']*)'/g)].map((match) => match[1]!);
        return literals
          .filter((value) => !UPPERCASE_PATTERNS.has(value))
          .filter((value) => !value.startsWith("^"))
          .filter((value) => !SNAKE.test(value))
          .map((value) => `${check.name}: '${value}'`);
      }),
    );
    expect(wrong).toEqual([]);
  });
});
