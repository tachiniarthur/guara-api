/**
 * Respostas do Malvo → linhas do banco do Guará. Funções puras (sem Nest nem banco), testadas com
 * os exemplos da documentação. O sync (E01/E02) junta os ids do Guará (`user_id`,
 * `connection_id`, `account_id`) e grava; aqui ficam só as conversões:
 *
 * - dinheiro: reais (número com casas) → centavos inteiros, arredondando metade para o par;
 * - datas: o DIA que o Malvo mandou, lido como veio. `2020-10-15T00:00:00Z` é 15/10; convertido
 *   para o fuso de São Paulo viraria 14/10;
 * - valores do Malvo (`CHECKING_ACCOUNT`, `BUY`…) → valores do Guará (`checking`, `contribution`…),
 *   guardando o original em `provider_*` quando ajuda o suporte.
 */
import type { InferInsertModel } from "drizzle-orm";
import type {
  bankAccounts,
  cardBills,
  investmentMovements,
  investmentPositions,
  transactions,
} from "@/infra/database/schema";
import { dec, reaisToCents } from "@/shared/finance/decimal";
import { INSTRUMENT_DEFAULTS, type InstrumentType } from "@/shared/portfolio/instruments";
import type { AssetClass } from "@/shared/portfolio/asset-classes";
import type {
  MalvoAccountRaw,
  MalvoBillRaw,
  MalvoInvestmentMovementRaw,
  MalvoInvestmentRaw,
  MalvoItemRaw,
  MalvoTransactionRaw,
} from "./malvo.types";

type Owned = "id" | "userId" | "createdAt" | "updatedAt";
export type MappedAccount = Omit<InferInsertModel<typeof bankAccounts>, Owned | "connectionId">;
export type MappedBill = Omit<InferInsertModel<typeof cardBills>, Owned | "accountId">;
/** `billProviderId`: id da fatura no Malvo; o sync troca pelo `card_bills.id`. */
export type MappedTransaction = Omit<
  InferInsertModel<typeof transactions>,
  Owned | "accountId" | "billId" | "categoryId" | "categorySource" | "merchantKey" | "note"
> & { billProviderId: string | null };
export type MappedPosition = Omit<InferInsertModel<typeof investmentPositions>, Owned>;
export type MappedMovement = Omit<
  InferInsertModel<typeof investmentMovements>,
  Owned | "positionId"
>;

const ISO_DAY = /^(\d{4}-\d{2}-\d{2})/;

/** O dia que o Malvo mandou (`2020-10-15T00:00:00.000Z` → `2020-10-15`), sem trocar de fuso. */
export function malvoDay(value: string | null | undefined): string | null {
  return value ? (ISO_DAY.exec(value)?.[1] ?? null) : null;
}

const instant = (value: string | null | undefined) => (value ? new Date(value) : null);
const absCents = (reais: number | null | undefined) => {
  const cents = reaisToCents(reais);
  return cents === null ? null : Math.abs(cents);
};

// --- Conexão (item) ------------------------------------------------------------------------

export type ConnectionStatus =
  "syncing" | "pending_user" | "active" | "expiring" | "expired" | "revoked" | "error";

/** Consentimento vencendo em menos disso vira `expiring` (avisar a pessoa para renovar). */
const EXPIRING_DAYS = 15;

/** Estado do Guará a partir do item do Malvo e da validade do consentimento. */
export function connectionStatus(item: MalvoItemRaw, now = new Date()): ConnectionStatus {
  if (item.executionStatus === "USER_AUTHORIZATION_REVOKED") return "revoked";
  const expiresAt = instant(item.consentExpiresAt);
  if (expiresAt && expiresAt <= now) return "expired";
  switch (item.status) {
    case "CREATING":
    case "UPDATING":
      return "syncing";
    case "LOGIN_IN_PROGRESS":
    case "WAITING_USER_INPUT":
    case "WAITING_USER_ACTION":
      return "pending_user";
    case "OUTDATED":
    case "LOGIN_ERROR":
      return "error";
    case "UPDATED":
      return expiresAt && expiresAt.getTime() - now.getTime() < EXPIRING_DAYS * 86_400_000
        ? "expiring"
        : "active";
  }
}

/** Campos da `bank_connections` que o item do Malvo atualiza. */
export function mapConnection(item: MalvoItemRaw, now = new Date()) {
  return {
    institutionName: item.connector.name,
    status: connectionStatus(item, now),
    providerStatus: item.status,
    providerExecutionStatus: item.executionStatus,
    consentExpiresAt: instant(item.consentExpiresAt),
    lastSyncedAt: instant(item.lastUpdatedAt),
    nextSyncAt: instant(item.nextAutoSyncAt),
  };
}

// --- Contas ----------------------------------------------------------------------------------

const ACCOUNT_TYPES: Record<string, MappedAccount["type"]> = {
  CHECKING_ACCOUNT: "checking",
  SAVINGS_ACCOUNT: "savings",
  CREDIT_CARD: "credit_card",
  LOAN_ACCOUNT: "loan",
};

/** "•••• 8670": só os 4 últimos dígitos, nunca o número inteiro. */
export function maskAccountNumber(number: string | null | undefined): string | null {
  const digits = (number ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : null;
}

export function mapAccount(raw: MalvoAccountRaw, institutionName: string): MappedAccount {
  const type = ACCOUNT_TYPES[raw.subtype] ?? (raw.type === "CREDIT" ? "credit_card" : "other");
  const card = type === "credit_card" ? raw.creditData : null;
  const balanceKnown = raw.balanceAvailable !== false;
  return {
    providerAccountId: raw.id,
    type,
    providerSubtype: raw.subtype,
    name: raw.marketingName?.trim() || raw.name,
    institutionName,
    maskedNumber: maskAccountNumber(
      card ? raw.number : (raw.bankData?.transferNumber ?? raw.number),
    ),
    currency: raw.currencyCode,
    balanceCents: balanceKnown ? reaisToCents(raw.balance) : null,
    creditLimitCents: card ? absCents(card.creditLimit) : null,
    availableCreditCents: card ? absCents(card.availableCreditLimit) : null,
    minimumPaymentCents: card ? absCents(card.minimumPayment) : null,
    billClosesOn: card ? malvoDay(card.balanceCloseDate) : null,
    billDueOn: card ? malvoDay(card.balanceDueDate) : null,
    cardBrand: card?.brand ?? null,
    cardLevel: card?.level ?? null,
    overdraftLimitCents: card ? null : absCents(raw.bankData?.overdraftContractedLimit),
    balanceUpdatedAt: instant(raw.balanceUpdatedAt),
  };
}

// --- Faturas ---------------------------------------------------------------------------------

export function mapBill(raw: MalvoBillRaw): MappedBill | null {
  const dueOn = malvoDay(raw.dueDate);
  const totalCents = reaisToCents(raw.totalAmount);
  if (!dueOn || totalCents === null) return null;
  const charges = (raw.financeCharges ?? [])
    .map((charge) => absCents(charge.amount) ?? 0)
    .reduce((sum, value) => sum + value, 0);
  return {
    providerBillId: raw.id,
    dueOn,
    totalCents,
    minimumPaymentCents: absCents(raw.minimumPaymentAmount),
    currency: raw.totalAmountCurrencyCode,
    allowsInstallments: raw.allowsInstallments,
    financeChargesCents: raw.financeCharges?.length ? charges : null,
  };
}

// --- Transações ------------------------------------------------------------------------------

const BILL_PAYMENT = /\bPAG(AMENTO|TO)\b|\bFATURA\b/i;

/**
 * Natureza do lançamento (regra inicial, PROVISÓRIA até o catálogo de categorias do Malvo estar
 * ligado): no cartão, débito é compra e crédito é estorno, menos o pagamento da fatura; na conta,
 * crédito é receita e débito é compra, menos o pagamento de fatura de cartão.
 */
export function transactionKind(
  raw: Pick<MalvoTransactionRaw, "type" | "description">,
  accountType: MappedAccount["type"],
): MappedTransaction["kind"] {
  const text = raw.description ?? "";
  if (accountType === "credit_card") {
    if (raw.type === "DEBIT") return "purchase";
    return BILL_PAYMENT.test(text) ? "card_bill_payment" : "refund";
  }
  if (raw.type === "CREDIT") return "income";
  return /\bFATURA\b/i.test(text) && /CART(AO|ÃO)/i.test(text) ? "card_bill_payment" : "purchase";
}

/**
 * Uma transação do Malvo, ou `null` quando não há o que gravar: valor zero (lançamento só
 * informativo) ou moeda estrangeira sem o valor convertido para a moeda da conta.
 */
export function mapTransaction(
  raw: MalvoTransactionRaw,
  account: { type: MappedAccount["type"]; currency: string },
): MappedTransaction | null {
  const foreign = raw.currencyCode !== account.currency;
  const inAccountCurrency = foreign ? raw.amountInAccountCurrency : raw.amount;
  const amountCents = absCents(inAccountCurrency);
  const occurredOn = malvoDay(raw.date);
  if (!amountCents || !occurredOn) return null;

  const card = raw.creditCardMetadata ?? null;
  const number = card?.installmentNumber ?? null;
  const total = card?.totalInstallments ?? null;
  const installments =
    number !== null && total !== null && total > 1 && number >= 1 && number <= total;
  const mcc = card?.payeeMCC ?? null;
  const description = (raw.description ?? raw.descriptionRaw ?? "").trim() || "Lançamento";

  return {
    providerTransactionId: raw.id,
    occurredOn,
    occurredAt: null,
    amountCents,
    direction: raw.type === "DEBIT" ? "debit" : "credit",
    kind: transactionKind({ type: raw.type, description }, account.type),
    status: raw.status === "PENDING" ? "pending" : "posted",
    originalCurrency: foreign ? raw.currencyCode : null,
    originalAmountCents: foreign ? absCents(raw.amount) : null,
    installmentNumber: installments ? number : null,
    installmentTotal: installments ? total : null,
    purchaseTotalCents: installments ? absCents(card?.totalAmount) || null : null,
    purchasedOn: installments ? malvoDay(card?.purchaseDate) : null,
    merchantMcc: mcc !== null && mcc >= 0 && mcc <= 9999 ? mcc : null,
    description,
    merchantName: raw.merchant?.name?.trim() || null,
    providerCategory: raw.category,
    providerCategoryId: raw.categoryId && /^\d{8}$/.test(raw.categoryId) ? raw.categoryId : null,
    billProviderId: card?.billId ?? null,
  };
}

/**
 * Categoria do Guará para a categoria do Malvo: a equivalência exata, senão a da categoria raiz
 * (`11010000` → `11000000`), senão `null` (fica para as regras e palavras-chave).
 */
export function resolveCategory(
  providerCategoryId: string | null,
  equivalences: ReadonlyMap<string, string | null>,
): string | null {
  if (!providerCategoryId) return null;
  return (
    equivalences.get(providerCategoryId) ??
    equivalences.get(`${providerCategoryId.slice(0, 2)}000000`) ??
    null
  );
}

// --- Investimentos ---------------------------------------------------------------------------

const INSTRUMENTS: Record<string, InstrumentType> = {
  STOCK: "stock",
  BDR: "bdr",
  REAL_ESTATE_FUND: "fii",
  ETF: "etf",
  TREASURY: "treasury",
  CDB: "cdb",
  LCI: "lci_lca",
  LCA: "lci_lca",
  DEBENTURES: "debenture",
  CRI: "debenture",
  CRA: "debenture",
  CORPORATE_DEBT: "debenture",
  RETIREMENT: "pension",
};

const FUND_CLASSES: Record<string, AssetClass> = {
  FIXED_INCOME_FUND: "fixed_income",
  STOCK_FUND: "equities",
  ETF_FUND: "equities",
  FI_AGRO: "real_estate",
};

const RATE_INDEXES: Record<string, NonNullable<MappedPosition["rateIndex"]>> = {
  CDI: "cdi",
  SELIC: "selic",
  IPCA: "ipca",
  IGPM: "igpm",
  "IGP-M": "igpm",
  PRE: "prefixed",
  PREFIXADO: "prefixed",
  PRE_FIXADO: "prefixed",
};

const TICKER = /^[A-Z]{4}\d{1,2}[A-Z]?$/;

export function instrumentOf(raw: Pick<MalvoInvestmentRaw, "type" | "subtype">): InstrumentType {
  if (raw.subtype && INSTRUMENTS[raw.subtype]) return INSTRUMENTS[raw.subtype]!;
  if (raw.type === "ETF") return "etf";
  if (raw.type === "MUTUAL_FUND") return "fund";
  if (raw.type === "SECURITY") return "pension";
  return "other";
}

function assetClassOf(raw: MalvoInvestmentRaw, instrument: InstrumentType): AssetClass {
  const fallback = INSTRUMENT_DEFAULTS[instrument].assetClass;
  if (instrument === "fund") return FUND_CLASSES[raw.subtype ?? ""] ?? "alternatives";
  if (fallback) return fallback;
  return raw.type === "FIXED_INCOME" ? "fixed_income" : "alternatives";
}

/** Número do Malvo como decimal em texto (`1.23456789` → "1.23456789"), sem ponto flutuante. */
const decimalText = (value: number | null | undefined, places: number) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? null
    : dec(value).toDecimalPlaces(places).toFixed();

/**
 * Uma posição do Malvo. Renda fixa e previdência vêm sem quantidade: entram como 1 unidade ao
 * custo aplicado, e o valor do dia vem de `market_value_cents` (o `balance`).
 */
export function mapInvestment(raw: MalvoInvestmentRaw, today: string): MappedPosition {
  const instrument = instrumentOf(raw);
  const defaults = INSTRUMENT_DEFAULTS[instrument];
  const costCents = absCents(raw.amountOriginal ?? raw.amount);
  const quantity = raw.quantity && raw.quantity > 0 ? dec(raw.quantity) : dec(1);
  const averagePriceCents =
    costCents === null ? 0 : dec(costCents).dividedBy(quantity).toDecimalPlaces(0).toNumber();
  const marketValueCents = absCents(raw.balance);
  const code = raw.code?.trim().toUpperCase() ?? "";
  return {
    assetClass: assetClassOf(raw, instrument),
    instrumentType: instrument,
    name: raw.name,
    symbol:
      ["stock", "unit", "fii", "etf", "bdr"].includes(instrument) && TICKER.test(code)
        ? code
        : null,
    risk: defaults.risk ?? "medium",
    quantity: quantity.toDecimalPlaces(8).toFixed(),
    averagePriceCents,
    manualValueCents: null,
    manualValueDate: null,
    marketValueCents,
    marketValueOn: marketValueCents === null ? null : (malvoDay(raw.date) ?? today),
    costCents,
    unitPrice: decimalText(raw.value, 10),
    ratePct: decimalText(raw.rate, 6),
    rateIndex: raw.rateType ? (RATE_INDEXES[raw.rateType.toUpperCase()] ?? "other") : null,
    fixedAnnualRatePct: decimalText(raw.fixedAnnualRate, 6),
    issuer: raw.issuer?.trim() || null,
    issuedOn: malvoDay(raw.issueDate),
    purchasedOn: malvoDay(raw.purchaseDate),
    maturesOn: malvoDay(raw.dueDate),
    providerType: raw.type,
    providerSubtype: raw.subtype,
    country: defaults.country,
    source: "malvo",
    externalId: raw.id,
  };
}

const MOVEMENT_KINDS: Record<string, MappedMovement["kind"]> = {
  BUY: "contribution",
  SELL: "redemption",
  AMORTIZATION: "amortization",
  INTEREST: "interest",
  TAX: "tax",
  TRANSFER: "transfer",
};

/** Uma movimentação do Malvo, ou `null` sem valor (portabilidade) ou com tipo desconhecido. */
export function mapInvestmentMovement(raw: MalvoInvestmentMovementRaw): MappedMovement | null {
  const kind = MOVEMENT_KINDS[raw.type];
  const amountCents = absCents(raw.amount);
  const occurredOn = malvoDay(raw.date ?? raw.tradeDate);
  if (!kind || !amountCents || !occurredOn) return null;
  return {
    kind,
    amountCents,
    quantity: raw.quantity && raw.quantity > 0 ? decimalText(raw.quantity, 8) : null,
    occurredOn,
    externalId: raw.id,
  };
}
