import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { toSpendingTransaction } from "@/modules/transactions/transaction-view";
import { TransactionsService } from "@/modules/transactions/transactions.service";
import { lastDayOfMonth, monthKeyInSaoPaulo } from "@/shared/dates";
import type { AccountDetailResponse, AccountListResponse } from "@/shared/schemas";
import { toAccount } from "./account-view";
import { AccountsService } from "./accounts.service";

const RECENT = 5;

/**
 * Rotas de contas e cartões (E03), em cima do contrato C1: saldos, fatura aberta, limite
 * disponível, movimento do mês e os últimos lançamentos. Conexão revogada some daqui (o
 * histórico continua nos lançamentos).
 */
@Injectable()
export class AccountsReadService {
  constructor(
    private readonly database: Database,
    private readonly accounts: AccountsService,
    private readonly transactions: TransactionsService,
  ) {}

  async list(userId: string): Promise<AccountListResponse> {
    const balances = await this.database.withUser(userId, (tx) =>
      this.accounts.balances(tx, userId),
    );
    if (!balances) return { hasAccounts: false, totalCents: null, cardBillsCents: null, data: [] };
    return {
      hasAccounts: true,
      totalCents: balances.totalCents,
      cardBillsCents: balances.cardBillsCents,
      data: balances.accounts.map(toAccount),
    };
  }

  async get(userId: string, id: string, now = new Date()): Promise<AccountDetailResponse> {
    const month = monthKeyInSaoPaulo(now);
    return this.database.withUser(userId, async (tx) => {
      const balance = (await this.accounts.balances(tx, userId))?.accounts.find(
        (account) => account.id === id,
      );
      if (!balance) throw AppException.notFound("Não encontramos essa conta.");
      const recent = await this.transactions.list(tx, userId, { accountIds: [id], limit: RECENT });
      const totals = await this.transactions.totals(tx, userId, {
        accountIds: [id],
        from: `${month}-01`,
        to: lastDayOfMonth(month),
      });
      return {
        ...toAccount(balance),
        month,
        monthSpentCents: totals.spentCents,
        monthIncomeCents: totals.incomeCents,
        recentTransactions: recent.data.map(toSpendingTransaction),
      };
    });
  }
}
