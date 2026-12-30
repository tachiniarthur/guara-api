import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import type { Account } from "@/shared/schemas";
import { AccountsRepository } from "./accounts.repository";

export type AccountType = "checking" | "savings" | "credit_card";

export interface AccountBalance {
  id: string;
  connectionId: string;
  /** Status da conexão (`active`, `expiring`, `expired`, `error`; revogadas ficam de fora). */
  connectionStatus: Account["connectionStatus"];
  /** Última sincronização da conexão (ISO); `null` se nunca sincronizou. */
  lastSyncedAt: string | null;
  type: AccountType;
  name: string;
  institutionName: string;
  maskedNumber: string | null;
  /** Conta: saldo disponível. Cartão: fatura aberta. `null` se o banco não informou. */
  balanceCents: number | null;
  creditLimitCents: number | null;
  balanceUpdatedAt: string | null;
}

export interface AccountBalances {
  accounts: AccountBalance[];
  /** Soma dos saldos das contas (corrente e poupança); `null` se alguma está sem saldo. */
  totalCents: number | null;
  /** Soma das faturas abertas dos cartões; `null` se algum está sem valor. */
  cardBillsCents: number | null;
}

const sumOrNull = (values: Array<number | null>) =>
  values.some((value) => value === null)
    ? null
    : values.reduce<number>((total, value) => total + (value ?? 0), 0);

/**
 * Contrato C1: saldos das contas e cartões das conexões não revogadas. `null` quando o usuário
 * não tem nenhuma conta (a UI mostra "—", nunca zero). Recebe o executor de quem chama.
 */
@Injectable()
export class AccountsService {
  constructor(private readonly repository: AccountsRepository) {}

  async balances(db: DbExecutor, userId: string): Promise<AccountBalances | null> {
    const rows = await this.repository.listActive(db, userId);
    if (rows.length === 0) return null;
    const accounts = rows.map(({ account, connectionStatus, lastSyncedAt }) => ({
      id: account.id,
      connectionId: account.connectionId,
      connectionStatus: connectionStatus as Account["connectionStatus"],
      lastSyncedAt: lastSyncedAt?.toISOString() ?? null,
      type: account.type as AccountType,
      name: account.name,
      institutionName: account.institutionName,
      maskedNumber: account.maskedNumber,
      balanceCents: account.balanceCents,
      creditLimitCents: account.creditLimitCents,
      balanceUpdatedAt: account.balanceUpdatedAt?.toISOString() ?? null,
    }));
    const deposits = accounts.filter((account) => account.type !== "credit_card");
    const cards = accounts.filter((account) => account.type === "credit_card");
    return {
      accounts,
      totalCents: deposits.length > 0 ? sumOrNull(deposits.map((a) => a.balanceCents)) : null,
      cardBillsCents: cards.length > 0 ? sumOrNull(cards.map((a) => a.balanceCents)) : null,
    };
  }
}
