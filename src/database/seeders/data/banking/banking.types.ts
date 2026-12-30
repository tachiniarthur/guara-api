import type { TransactionDirection, TransactionKind } from "@/shared/spending";

export type SeedAccountType = "checking" | "savings" | "credit_card";

export interface SeedAccount {
  key: string;
  bank: string;
  type: SeedAccountType;
  name: string;
  maskedNumber: string;
  creditLimitCents: number | null;
}

export interface SeedBank {
  key: string;
  institution: string;
  accounts: SeedAccount[];
}

export interface SeedTransaction {
  providerTransactionId: string;
  account: string;
  occurredOn: string;
  occurredAt: Date | null;
  amountCents: number;
  direction: TransactionDirection;
  kind: TransactionKind;
  description: string;
  merchantName: string | null;
  providerCategory: string | null;
  status: "posted" | "pending";
  installmentNumber: number | null;
  installmentTotal: number | null;
  purchaseTotalCents: number | null;
  purchasedOn: string | null;
}

export interface SeedBanking {
  banks: SeedBank[];
  transactions: SeedTransaction[];
  /** Conta: saldo; cartão: fatura aberta (o que foi comprado depois do último pagamento). */
  balances: Record<string, number>;
  /** Faturas fechadas por cartão: mês (YYYY-MM) e total. */
  bills: Record<string, { month: string; totalCents: number }[]>;
  /** Primeiro dia das "últimas 2 semanas" (o segundo `transactions-synced`). */
  recentFrom: string;
  /** Dias até o consentimento do Open Finance vencer. */
  consentDays: number;
}
