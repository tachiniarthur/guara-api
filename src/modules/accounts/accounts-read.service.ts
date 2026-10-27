import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import {
  type TransactionItem,
  TransactionsService,
} from "@/modules/transactions/transactions.service";
import { addDaysToDayKey, addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import type { AccountDetailResponse, AccountListResponse } from "@/shared/schemas";
import { incomeEffect, spendingEffect } from "@/shared/spending";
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
    const today = dayKeyInSaoPaulo(now);
    const month = today.slice(0, 7);
    return this.database.withUser(userId, async (tx) => {
      const balance = (await this.accounts.balances(tx, userId))?.accounts.find(
        (account) => account.id === id,
      );
      if (!balance) throw AppException.notFound("Não encontramos essa conta.");
      const recent = await this.transactions.list(tx, userId, { accountIds: [id], limit: RECENT });
      const items: TransactionItem[] = [];
      let cursor: string | undefined;
      do {
        const page = await this.transactions.list(tx, userId, {
          accountIds: [id],
          from: `${month}-01`,
          to: addDaysToDayKey(addMonthsToDayKey(`${month}-01`, 1), -1),
          cursor,
          limit: 500,
        });
        items.push(...page.data);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return {
        ...toAccount(balance),
        month,
        monthSpentCents: items.reduce((total, item) => total + spendingEffect(item), 0),
        monthIncomeCents: items.reduce((total, item) => total + incomeEffect(item), 0),
        recentTransactions: recent.data.map((item) => ({
          id: item.id,
          accountId: item.accountId,
          occurredOn: item.occurredOn,
          occurredAt: item.occurredAt,
          amountCents: item.amountCents,
          direction: item.direction,
          kind: item.kind,
          description: item.description,
          merchantName: item.merchantName,
          categoryId: item.categoryId,
          categorySource: item.categorySource,
        })),
      };
    });
  }
}
