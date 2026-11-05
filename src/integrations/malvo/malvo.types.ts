/*
 * Respostas da API do Malvo como a documentação descreve (https://docs.malvo.io, conferida em
 * 05/11/2026). Dinheiro vem em REAIS, número JSON com casas decimais (`-212.45`), nunca em
 * centavos; datas em ISO UTC (`2020-10-15T00:00:00.000Z`). Só os campos que o Guará usa; o resto
 * da resposta é ignorado. Dados de extrato e de titular são sensíveis: nunca logar.
 */

/** Envelope das listas por página (`GET /accounts`, `/investments`, `/consents`…). */
export interface MalvoPageEnvelope<T> {
  page: number;
  total: number;
  totalPages: number;
  results: T[];
}

/** Envelope das transações por cursor (`GET /v2/transactions`): 500 por página. */
export interface MalvoCursorEnvelope<T> {
  results: T[];
  /** Query string da próxima página; `null` no fim. */
  next: string | null;
}

export type MalvoItemStatus =
  | "CREATING"
  | "UPDATING"
  | "LOGIN_IN_PROGRESS"
  | "WAITING_USER_INPUT"
  | "WAITING_USER_ACTION"
  | "UPDATED"
  | "OUTDATED"
  | "LOGIN_ERROR";

/** `GET /items/{id}`: a conexão com uma instituição. */
export interface MalvoItemRaw {
  id: string;
  connector: { id: number; name: string; imageUrl?: string | null; primaryColor?: string | null };
  status: MalvoItemStatus;
  /** Etapa da execução (`SUCCESS`, `USER_AUTHORIZATION_PENDING`, `USER_AUTHORIZATION_REVOKED`…). */
  executionStatus: string | null;
  lastUpdatedAt: string | null;
  nextAutoSyncAt?: string | null;
  consentExpiresAt: string | null;
}

/** `GET /accounts?itemId=`. */
export interface MalvoAccountRaw {
  id: string;
  itemId: string;
  type: "BANK" | "CREDIT";
  /** CHECKING_ACCOUNT, SAVINGS_ACCOUNT, LOAN_ACCOUNT, CASH_ACCOUNT, OTHER_ACCOUNT ou CREDIT_CARD. */
  subtype: string;
  /** Cartão: mascarado (`xxxx8670`). */
  number: string | null;
  name: string;
  marketingName?: string | null;
  /** Reais; `null` quando `balanceAvailable` é `false` (multimoeda). Cartão: fatura aberta. */
  balance: number | null;
  balanceAvailable?: boolean;
  balanceUpdatedAt?: string | null;
  currencyCode: string;
  bankData?: {
    transferNumber?: string | null;
    closingBalance?: number | null;
    automaticallyInvestedBalance?: number | null;
    overdraftContractedLimit?: number | null;
    overdraftUsedLimit?: number | null;
  } | null;
  creditData?: {
    level?: string | null;
    brand?: string | null;
    balanceCloseDate?: string | null;
    balanceDueDate?: string | null;
    availableCreditLimit?: number | null;
    minimumPayment?: number | null;
    creditLimit?: number | null;
    status?: string | null;
  } | null;
}

/** `GET /v2/transactions?accountId=`. */
export interface MalvoTransactionRaw {
  id: string;
  accountId: string;
  description: string | null;
  descriptionRaw?: string | null;
  currencyCode: string;
  /** Reais, com sinal: negativo é saída. Em moeda estrangeira, na moeda de `currencyCode`. */
  amount: number;
  /** Valor convertido para a moeda da conta (compra em USD num cartão em BRL). */
  amountInAccountCurrency?: number | null;
  date: string;
  type: "DEBIT" | "CREDIT";
  status: "POSTED" | "PENDING" | "UNKNOWN" | null;
  category: string | null;
  /** 8 dígitos (`05000000`). */
  categoryId?: string | null;
  merchant?: { name?: string | null; businessName?: string | null; cnpj?: string | null } | null;
  creditCardMetadata?: {
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    totalAmount?: number | null;
    purchaseDate?: string | null;
    payeeMCC?: number | null;
    billId?: string | null;
  } | null;
}

/** `GET /bills?accountId=`: fatura de cartão. */
export interface MalvoBillRaw {
  id: string;
  dueDate: string;
  totalAmount: number;
  totalAmountCurrencyCode: string;
  minimumPaymentAmount: number | null;
  allowsInstallments: boolean | null;
  financeCharges?: { amount: number | null }[] | null;
}

/** `GET /investments?itemId=`. */
export interface MalvoInvestmentRaw {
  id: string;
  /** Ticker, CNPJ do fundo ou código interno. */
  code: string | null;
  name: string;
  /** COE, EQUITY, ETF, FIXED_INCOME, MUTUAL_FUND, SECURITY ou OTHER. */
  type: string;
  /** CDB, LCI, TREASURY, STOCK, REAL_ESTATE_FUND, MULTIMARKET_FUND, RETIREMENT… */
  subtype: string | null;
  /** Saldo líquido atual (valor de mercado), reais. */
  balance: number | null;
  /** Valor bruto. */
  amount: number | null;
  /** Valor aplicado (custo). */
  amountOriginal?: number | null;
  /** Valor da cota/unidade em `date`. */
  value?: number | null;
  quantity?: number | null;
  date: string | null;
  currencyCode: string;
  /** % sobre o indexador (`110` = 110% do CDI). */
  rate?: number | null;
  rateType?: string | null;
  fixedAnnualRate?: number | null;
  issuer?: string | null;
  issueDate?: string | null;
  purchaseDate?: string | null;
  dueDate?: string | null;
  /** `ACTIVE`, `PENDING` ou `TOTAL_WITHDRAWAL` (resgatado). */
  status: string | null;
}

/** `GET /investments/{id}/transactions`. */
export interface MalvoInvestmentMovementRaw {
  id: string;
  /** BUY, SELL, TAX, INTEREST, AMORTIZATION ou TRANSFER. */
  type: string;
  /** Reais; `null` em portabilidade. */
  amount: number | null;
  quantity: number | null;
  date: string | null;
  tradeDate: string | null;
}
