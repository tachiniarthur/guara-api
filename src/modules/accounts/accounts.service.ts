import { Injectable } from "@nestjs/common";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { bankAccounts, bankConnections } = schema;

export type AccountType = "checking" | "savings" | "credit_card";

export interface AccountBalance {
  id: string;
  connectionId: string;
  /** Status da conexão (`active`, `expiring`, `expired`, `error`; revogadas ficam de fora). */
  connectionStatus: string;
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
  async balances(db: DbExecutor, userId: string): Promise<AccountBalances | null> {
    const rows = await db
      .select({
        account: bankAccounts,
        connectionStatus: bankConnections.status,
        lastSyncedAt: bankConnections.lastSyncedAt,
      })
      .from(bankAccounts)
      .innerJoin(bankConnections, eq(bankConnections.id, bankAccounts.connectionId))
      .where(and(eq(bankAccounts.userId, userId), ne(bankConnections.status, "revoked")))
      // Contas antes dos cartões; a ordem não depende do horário de criação (o sync cria várias
      // na mesma transação).
      .orderBy(
        sql`case ${bankAccounts.type} when 'checking' then 1 when 'savings' then 2 else 3 end`,
        asc(bankAccounts.name),
        asc(bankAccounts.id),
      );
    if (rows.length === 0) return null;
    const accounts = rows.map(({ account, connectionStatus, lastSyncedAt }) => ({
      id: account.id,
      connectionId: account.connectionId,
      connectionStatus,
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
