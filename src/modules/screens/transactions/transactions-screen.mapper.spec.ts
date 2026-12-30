import type {
  Account,
  Anomaly,
  Budget,
  Category,
  SpendingSummaryResponse,
  Transaction,
} from "@/shared/schemas";
import { toTransactionDetailScreen } from "./transaction-detail.mapper";
import { toTransactionsScreen } from "./transactions-screen.mapper";

const unusualOn = (occurredOn: string, amountCents: number) =>
  ({
    id: `anomaly-${occurredOn}`,
    transaction: { id: "t1", occurredOn, occurredAt: null, amountCents },
  }) as Anomaly;

const accountsOf = (...data: Account[]) => ({
  hasAccounts: data.length > 0,
  totalCents: null,
  cardBillsCents: null,
  data,
});

function noticeFor(...data: Anomaly[]) {
  const summary = {
    month: "2026-11",
    incomeCents: 0,
    spentCents: 0,
    balanceCents: 0,
    categories: [],
  } as unknown as SpendingSummaryResponse;
  const pendingAnomalies = { data };
  return toTransactionsScreen({
    hasTransactions: true,
    summary,
    accounts: accountsOf(),
    pendingAnomalies,
  }).unusualNotice;
}

describe("aviso de compra fora do padrão nos lançamentos", () => {
  it("fala da compra mais recente do mês da tela", () => {
    expect(noticeFor(unusualOn("2026-11-20", 98_700), unusualOn("2026-11-02", 100))).toContain(
      "987,00",
    );
  });

  it("ignora a pendência de outro mês, que não está na lista", () => {
    expect(noticeFor(unusualOn("2026-10-30", 98_700))).toBeNull();
  });
});

describe("compra sem teto no detalhe do lançamento", () => {
  const noteWith = (budgetCategoryIds: Array<string | null>) =>
    toTransactionDetailScreen({
      transaction: {
        id: "t1",
        accountId: "acc",
        categoryId: "bakery",
        direction: "debit",
        description: "PADARIA",
        merchantName: null,
        amountCents: 1_000,
        occurredOn: "2026-11-20",
        occurredAt: null,
      } as Transaction,
      accounts: accountsOf({
        id: "acc",
        institutionName: "Banco Dev",
        type: "checking",
      } as Account),
      categories: {
        data: [
          { id: "food", name: "Alimentação", subcategories: [{ id: "bakery", name: "Padaria" }] },
        ] as unknown as Category[],
      },
      pendingAnomalies: { data: [] },
      budgets: { data: budgetCategoryIds.map((categoryId) => ({ categoryId }) as Budget) },
    }).noBudgetNote;

  it("avisa quando nenhum teto cobre a compra", () => {
    expect(noteWith(["leisure"])).toBe(
      "Esta compra não entra em nenhum teto. Você não tem teto para Alimentação.",
    );
  });

  it("não avisa com teto da categoria de cima ou com o teto total", () => {
    expect(noteWith(["food"])).toBeNull();
    expect(noteWith([null])).toBeNull();
  });
});
