import { Injectable } from "@nestjs/common";
import {
  type SQL,
  type SQLWrapper,
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { decodeCursor, toCursorPage } from "@/common/http";
import { type DbExecutor, schema } from "@/infra/database";
import { addMonthsToMonthKey, dayKeyInSaoPaulo } from "@/shared/dates";
import type { CursorPage } from "@/shared/schemas";
import {
  type CategorySpending,
  INCOME_CREDIT_KINDS,
  type MerchantTotal,
  SPENDING_CREDIT_KINDS,
  SPENDING_DEBIT_KINDS,
  type TransactionDirection,
  type TransactionKind,
} from "@/shared/spending";

const { transactions } = schema;

export type CategorySource = "rule" | "provider" | "keyword" | "manual";

/** Lançamento como os módulos de gastos leem. */
export interface TransactionItem {
  id: string;
  accountId: string;
  /** Dia em São Paulo, YYYY-MM-DD. */
  occurredOn: string;
  /** ISO; `null` quando o banco só informa a data. */
  occurredAt: string | null;
  /** Sempre positivo. */
  amountCents: number;
  direction: TransactionDirection;
  kind: TransactionKind;
  /** Texto do extrato: nunca logar. */
  description: string;
  merchantName: string | null;
  merchantKey: string | null;
  categoryId: string | null;
  categorySource: CategorySource | null;
  providerCategory: string | null;
  /** Nota do usuário (E04). */
  note: string | null;
  /** Quando o lançamento chegou ao Guará (ISO). */
  createdAt: string;
}

/** Gasto de uma categoria num mês. */
export interface MonthCategorySpending extends CategorySpending {
  /** YYYY-MM (São Paulo). */
  month: string;
}

/** Quais lançamentos entram; campos ausentes não filtram. */
export interface TransactionFilter {
  /** Dias de São Paulo, inclusive. */
  from?: string;
  to?: string;
  accountIds?: string[];
  /** `null` na lista = sem categoria. */
  categoryIds?: Array<string | null>;
  ids?: string[];
  kinds?: readonly TransactionKind[];
  directions?: TransactionDirection[];
  /** Estabelecimentos normalizados (`merchant_key`). */
  merchantKeys?: string[];
  /** Trecho da descrição ou do nome do estabelecimento (sem diferenciar caixa nem acento). */
  search?: string;
  /** Com `search`: lançamentos destas categorias também entram. */
  searchCategoryIds?: Array<string | null>;
}

export interface TransactionListFilter extends TransactionFilter {
  cursor?: string;
  /** 1 a 500. */
  limit: number;
}

/** Gasto (débitos menos estornos) e receita, pelas regras de `shared/spending`. */
export interface SpendingTotals {
  spentCents: number;
  incomeCents: number;
}

export interface DayTotals extends SpendingTotals {
  /** YYYY-MM-DD (São Paulo). */
  occurredOn: string;
}

export interface MonthlyTotals extends SpendingTotals {
  /** YYYY-MM (São Paulo). */
  month: string;
}

const cursorSchema = z.object({ occurredOn: z.iso.date(), id: z.uuid() });

/** `%` e `_` do texto do usuário são literais no `like`. */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const ACCENTED = "áàâãäéèêëíìîïóòôõöúùûüçñ";
const UNACCENTED = "aaaaaeeeeiiiiooooouuuucn";
/** Minúsculas e sem acento, para a busca. */
const searchable = (value: SQLWrapper) =>
  sql`translate(lower(${value}), ${ACCENTED}, ${UNACCENTED})`;

/** A coluna contém o texto, sem diferenciar caixa nem acento. */
const contains = (column: SQLWrapper, text: string) =>
  sql`${searchable(column)} like ${searchable(sql`${likePattern(text)}::text`)}`;

/** Alguma das categorias; `null` na lista = sem categoria. */
function inCategories(categoryIds: ReadonlyArray<string | null>): SQL {
  const ids = categoryIds.filter((id): id is string => id !== null);
  return (
    or(
      ids.length > 0 ? inArray(transactions.categoryId, ids) : undefined,
      categoryIds.includes(null) ? isNull(transactions.categoryId) : undefined,
    ) ?? sql`false`
  );
}

const list = (values: readonly string[]) =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  );

/** Gasto do lançamento em SQL, igual a `spendingEffect` de `shared/spending`. */
const SPENDING = sql<number>`case
  when ${transactions.direction} = 'debit' and ${transactions.kind} in (${list(SPENDING_DEBIT_KINDS)}) then ${transactions.amountCents}
  when ${transactions.direction} = 'credit' and ${transactions.kind} in (${list(SPENDING_CREDIT_KINDS)}) then -${transactions.amountCents}
  else 0 end`;
/** Receita do lançamento em SQL, igual a `incomeEffect`. */
const INCOME = sql<number>`case
  when ${transactions.direction} = 'credit' and ${transactions.kind} in (${list(INCOME_CREDIT_KINDS)}) then ${transactions.amountCents}
  else 0 end`;

const MONTH = sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`;

const CATEGORY_TOTALS = {
  spent: sql<string>`sum(${SPENDING})`,
  count: sql<string>`count(*) filter (where ${SPENDING} <> 0)`,
};

const toCategorySpending = (row: {
  categoryId: string | null;
  spent: string;
  count: string;
}): CategorySpending => ({
  categoryId: row.categoryId,
  spentCents: Number(row.spent),
  count: Number(row.count),
});

/** Somas em texto: um `bigint` do Postgres pode não caber num `number`. */
const TOTALS = {
  spent: sql<string | null>`sum(${SPENDING})`,
  income: sql<string | null>`sum(${INCOME})`,
};

/** Sem lançamento, a soma do Postgres vem `null`: aqui é zero. */
const toTotals = (row?: { spent: string | null; income: string | null }): SpendingTotals => ({
  spentCents: Number(row?.spent ?? 0),
  incomeCents: Number(row?.income ?? 0),
});

function toItem(row: typeof transactions.$inferSelect): TransactionItem {
  return {
    id: row.id,
    accountId: row.accountId,
    occurredOn: row.occurredOn,
    occurredAt: row.occurredAt?.toISOString() ?? null,
    amountCents: row.amountCents,
    direction: row.direction as TransactionDirection,
    kind: row.kind as TransactionKind,
    description: row.description,
    merchantName: row.merchantName,
    merchantKey: row.merchantKey,
    categoryId: row.categoryId,
    categorySource: row.categorySource as CategorySource | null,
    providerCategory: row.providerCategory,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Condições de um filtro (menos a página). */
function matches(userId: string, filter: TransactionFilter): SQL | undefined {
  const conditions: Array<SQL | undefined> = [eq(transactions.userId, userId)];
  if (filter.from) conditions.push(gte(transactions.occurredOn, filter.from));
  if (filter.to) conditions.push(lte(transactions.occurredOn, filter.to));
  if (filter.accountIds) conditions.push(inArray(transactions.accountId, filter.accountIds));
  if (filter.ids) conditions.push(inArray(transactions.id, filter.ids));
  if (filter.kinds) conditions.push(inArray(transactions.kind, [...filter.kinds]));
  if (filter.directions) conditions.push(inArray(transactions.direction, filter.directions));
  if (filter.merchantKeys) conditions.push(inArray(transactions.merchantKey, filter.merchantKeys));
  if (filter.search) {
    conditions.push(
      or(
        contains(transactions.description, filter.search),
        contains(transactions.merchantName, filter.search),
        filter.searchCategoryIds ? inCategories(filter.searchCategoryIds) : undefined,
      ),
    );
  }
  if (filter.categoryIds) conditions.push(inCategories(filter.categoryIds));
  return and(...conditions);
}

/** SQL dos lançamentos. Todo método filtra por `user_id`, além do RLS. */
@Injectable()
export class TransactionsRepository {
  /** Lançamentos do mais recente ao mais antigo, paginados por cursor. */
  async list(
    db: DbExecutor,
    userId: string,
    filter: TransactionListFilter,
  ): Promise<CursorPage<TransactionItem>> {
    const limit = Math.min(Math.max(filter.limit, 1), 500);
    const conditions = [matches(userId, filter)];
    if (filter.cursor) {
      const cursor = decodeCursor(filter.cursor, cursorSchema);
      conditions.push(
        sql`(${transactions.occurredOn}, ${transactions.id}) < (${cursor.occurredOn}::date, ${cursor.id}::uuid)`,
      );
    }
    const rows = await db
      .select()
      .from(transactions)
      .where(and(...conditions))
      .orderBy(desc(transactions.occurredOn), desc(transactions.id))
      .limit(limit + 1);
    return toCursorPage(rows, limit, (row) => ({ occurredOn: row.occurredOn, id: row.id }), toItem);
  }

  async count(db: DbExecutor, userId: string, filter: TransactionFilter): Promise<number> {
    return db.$count(transactions, matches(userId, filter));
  }

  /** Os maiores lançamentos do filtro, do maior ao menor. */
  async largest(
    db: DbExecutor,
    userId: string,
    filter: TransactionListFilter,
  ): Promise<TransactionItem[]> {
    const rows = await db
      .select()
      .from(transactions)
      .where(matches(userId, filter))
      .orderBy(desc(transactions.amountCents), desc(transactions.occurredOn), desc(transactions.id))
      .limit(filter.limit);
    return rows.map(toItem);
  }

  /** O maior lançamento de cada dia do filtro, um por sentido. */
  async largestByDay(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<TransactionItem[]> {
    const rows = await db
      .selectDistinctOn([transactions.occurredOn, transactions.direction])
      .from(transactions)
      .where(matches(userId, filter))
      .orderBy(transactions.occurredOn, transactions.direction, desc(transactions.amountCents));
    return rows.map(toItem);
  }

  /** Entradas menos saídas (sem regra de gasto) de cada dia com lançamento no filtro. */
  async netByDay(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<Map<string, number>> {
    const rows = await db
      .select({
        day: transactions.occurredOn,
        net: sql<string>`sum(case when ${transactions.direction} = 'debit' then -${transactions.amountCents} else ${transactions.amountCents} end)`,
      })
      .from(transactions)
      .where(matches(userId, filter))
      .groupBy(transactions.occurredOn);
    return new Map(rows.map((row) => [row.day, Number(row.net)]));
  }

  /** Gasto e receita somados dos lançamentos do filtro. */
  async totals(db: DbExecutor, userId: string, filter: TransactionFilter): Promise<SpendingTotals> {
    const [row] = await db.select(TOTALS).from(transactions).where(matches(userId, filter));
    return toTotals(row);
  }

  /** Gasto e receita de cada dia com lançamento no filtro. */
  async totalsByDay(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<DayTotals[]> {
    const rows = await db
      .select({ occurredOn: transactions.occurredOn, ...TOTALS })
      .from(transactions)
      .where(matches(userId, filter))
      .groupBy(transactions.occurredOn);
    return rows.map((row) => ({ occurredOn: row.occurredOn, ...toTotals(row) }));
  }

  /** Gasto por categoria no filtro, do maior ao menor. */
  async sumsByCategory(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<CategorySpending[]> {
    const rows = await db
      .select({ categoryId: transactions.categoryId, ...CATEGORY_TOTALS })
      .from(transactions)
      .where(matches(userId, filter))
      .groupBy(transactions.categoryId);
    return rows
      .map(toCategorySpending)
      .filter((row) => row.count > 0)
      .sort((a, b) => b.spentCents - a.spentCents);
  }

  /** Gasto por categoria em cada mês do filtro (só as que têm gasto). */
  async sumsByMonthAndCategory(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<MonthCategorySpending[]> {
    const rows = await db
      .select({ month: MONTH, categoryId: transactions.categoryId, ...CATEGORY_TOTALS })
      .from(transactions)
      .where(matches(userId, filter))
      .groupBy(sql`1`, transactions.categoryId);
    return rows
      .map(({ month, ...row }) => ({ month, ...toCategorySpending(row) }))
      .filter((row) => row.count > 0);
  }

  /**
   * Estabelecimentos com maior gasto no filtro, até `limit`. O nome é o do lançamento mais
   * recente; gasto líquido zero ou negativo (estornado) fica de fora.
   */
  async topMerchants(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
    limit: number,
  ): Promise<MerchantTotal[]> {
    const spent = sql<string>`sum(${SPENDING})`;
    const rows = await db
      .select({
        merchantKey: transactions.merchantKey,
        merchantName: sql<
          string | null
        >`(array_agg(${transactions.merchantName} order by ${transactions.occurredOn} desc, ${transactions.id} desc))[1]`,
        spent,
        count: sql<string>`count(*)`,
      })
      .from(transactions)
      .where(
        and(
          matches(userId, filter),
          isNotNull(transactions.merchantKey),
          ne(transactions.merchantKey, ""),
          sql`${SPENDING} <> 0`,
        ),
      )
      .groupBy(transactions.merchantKey)
      .having(sql`${spent} > 0`)
      .orderBy(desc(spent), asc(transactions.merchantKey))
      .limit(limit);
    return rows.map((row) => ({
      merchantKey: row.merchantKey!,
      merchantName: row.merchantName ?? row.merchantKey!,
      spentCents: Number(row.spent),
      count: Number(row.count),
    }));
  }

  /** Meses (`YYYY-MM`) do filtro com algum lançamento. */
  async monthsWithTransactions(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<Set<string>> {
    const rows = await db
      .selectDistinct({ month: MONTH })
      .from(transactions)
      .where(matches(userId, filter));
    return new Set(rows.map((row) => row.month));
  }

  /**
   * Gasto e receita de cada um dos últimos `months` meses (o atual incluso), do mais antigo ao
   * mais novo; mês sem lançamento vem com zero (quem chama decide `null` para quem não tem conta).
   */
  async monthlyTotals(
    db: DbExecutor,
    userId: string,
    options: { months: number; now?: Date },
  ): Promise<MonthlyTotals[]> {
    const months = Math.min(Math.max(options.months, 1), 36);
    const today = dayKeyInSaoPaulo(options.now ?? new Date());
    const firstMonth = addMonthsToMonthKey(today.slice(0, 7), 1 - months);
    const rows = await db
      .select({ month: MONTH, ...TOTALS })
      .from(transactions)
      .where(matches(userId, { from: `${firstMonth}-01`, to: today }))
      .groupBy(sql`1`);
    const byMonth = new Map(rows.map((row) => [row.month, row]));
    return Array.from({ length: months }, (_, index) => {
      const month = addMonthsToMonthKey(firstMonth, index);
      return { month, ...toTotals(byMonth.get(month)) };
    });
  }

  /**
   * Troca a categoria dos lançamentos. Uma escolha à mão (`manual`) nunca é sobrescrita por
   * regra, provedor ou palavra-chave: só outra escolha à mão a troca. `categoryId: null` limpa.
   * Devolve quantos mudaram.
   */
  async setCategory(
    db: DbExecutor,
    userId: string,
    transactionIds: string[],
    categoryId: string | null,
    source: CategorySource,
  ): Promise<number> {
    if (transactionIds.length === 0) return 0;
    const rows = await db
      .update(transactions)
      .set({ categoryId, categorySource: categoryId === null ? null : source })
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.id, transactionIds),
          source === "manual"
            ? undefined
            : or(isNull(transactions.categorySource), ne(transactions.categorySource, "manual")),
        ),
      )
      .returning({ id: transactions.id });
    return rows.length;
  }

  /** Grava (ou limpa, com `null`) a nota do usuário. Devolve se o lançamento existe. */
  async setNote(
    db: DbExecutor,
    userId: string,
    transactionId: string,
    note: string | null,
  ): Promise<boolean> {
    const rows = await db
      .update(transactions)
      .set({ note })
      .where(and(eq(transactions.userId, userId), eq(transactions.id, transactionId)))
      .returning({ id: transactions.id });
    return rows.length > 0;
  }

  /** Estabelecimentos (`merchant_key`) distintos dos lançamentos informados, sem os nulos. */
  async merchantKeysOf(
    db: DbExecutor,
    userId: string,
    transactionIds: string[],
  ): Promise<string[]> {
    if (transactionIds.length === 0) return [];
    const rows = await db
      .selectDistinct({ merchantKey: transactions.merchantKey })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), inArray(transactions.id, transactionIds)));
    return rows.flatMap((row) => (row.merchantKey ? [row.merchantKey] : []));
  }

  /** Lançamentos pelos ids (só os do usuário), na ordem de data. */
  async byIds(db: DbExecutor, userId: string, ids: string[]): Promise<TransactionItem[]> {
    if (ids.length === 0) return [];
    const rows = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, userId), inArray(transactions.id, ids)))
      .orderBy(desc(transactions.occurredOn), desc(transactions.id));
    return rows.map(toItem);
  }

  /** Dia do lançamento mais antigo do usuário; `null` sem nenhum. */
  async firstTransactionOn(db: DbExecutor, userId: string): Promise<string | null> {
    const [row] = await db
      .select({ first: sql<string | null>`min(${transactions.occurredOn})::text` })
      .from(transactions)
      .where(eq(transactions.userId, userId));
    return row?.first ?? null;
  }
}
