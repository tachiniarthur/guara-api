import {
  connectionStatus,
  mapAccount,
  mapBill,
  mapConnection,
  mapInvestment,
  mapInvestmentMovement,
  mapTransaction,
  maskAccountNumber,
  malvoDay,
  resolveCategory,
} from "./malvo.mapping";
import type {
  MalvoAccountRaw,
  MalvoInvestmentRaw,
  MalvoItemRaw,
  MalvoTransactionRaw,
} from "./malvo.types";

// Exemplos da documentação do Malvo (docs.malvo.io, 05/11/2026), só com os campos usados.
const item: MalvoItemRaw = {
  id: "a8f4f3e1-7b2c-4d4e-8f9a-0b1c2d3e4f5a",
  connector: { id: 612, name: "Nubank" },
  status: "UPDATED",
  executionStatus: "SUCCESS",
  lastUpdatedAt: "2025-01-02T08:00:00.000Z",
  nextAutoSyncAt: "2025-01-03T08:00:00.000Z",
  consentExpiresAt: null,
};

const checking: MalvoAccountRaw = {
  id: "acc-checking",
  itemId: item.id,
  type: "BANK",
  subtype: "CHECKING_ACCOUNT",
  number: "0001/12345-0",
  name: "Conta Corrente",
  balance: 1500.5,
  balanceAvailable: true,
  currencyCode: "BRL",
  bankData: { transferNumber: "0001/12345-0", overdraftContractedLimit: 1000 },
};

const card: MalvoAccountRaw = {
  id: "a658c848-e475-457b-8565-d1fffba127c4",
  itemId: item.id,
  type: "CREDIT",
  subtype: "CREDIT_CARD",
  number: "xxxx8670",
  name: "Mastercard Black",
  marketingName: "BANCO EXEMPLO MASTERCARD BLACK",
  balance: 1209.5,
  balanceAvailable: true,
  balanceUpdatedAt: "2026-07-19T12:00:00.000Z",
  currencyCode: "BRL",
  creditData: {
    level: "BLACK",
    brand: "MASTERCARD",
    balanceCloseDate: "2022-01-03",
    balanceDueDate: "2022-01-10",
    availableCreditLimit: 2000,
    minimumPayment: 161.9,
    creditLimit: 3000,
  },
};

const debit: MalvoTransactionRaw = {
  id: "a8534c85-53ce-4f21-94d7-50e9d2ee4957",
  accountId: "562b795d-1653-429f-be86-74ead9502813",
  description: "* PROV * COMPRA TESOURO DIRETO CLIENTES",
  currencyCode: "BRL",
  amount: -212.45,
  date: "2020-10-15T00:00:00.000Z",
  type: "DEBIT",
  status: "POSTED",
  category: "Fixed Income Investment",
};

describe("Malvo → banco do Guará", () => {
  it("lê o dia como veio, sem trocar de fuso", () => {
    expect(malvoDay("2020-10-15T00:00:00.000Z")).toBe("2020-10-15");
    expect(malvoDay("2023-07-20T00:00:00")).toBe("2023-07-20");
    expect(malvoDay(null)).toBeNull();
  });

  it("traduz o item para a conexão", () => {
    const now = new Date("2025-01-02T12:00:00Z");
    expect(mapConnection(item, now)).toMatchObject({
      institutionName: "Nubank",
      status: "active",
      providerStatus: "UPDATED",
      lastSyncedAt: new Date("2025-01-02T08:00:00.000Z"),
      nextSyncAt: new Date("2025-01-03T08:00:00.000Z"),
    });
    expect(connectionStatus({ ...item, status: "UPDATING" }, now)).toBe("syncing");
    expect(connectionStatus({ ...item, status: "LOGIN_IN_PROGRESS" }, now)).toBe("pending_user");
    expect(connectionStatus({ ...item, status: "LOGIN_ERROR" }, now)).toBe("error");
    expect(connectionStatus({ ...item, executionStatus: "USER_AUTHORIZATION_REVOKED" }, now)).toBe(
      "revoked",
    );
    expect(connectionStatus({ ...item, consentExpiresAt: "2025-01-10T00:00:00Z" }, now)).toBe(
      "expiring",
    );
    expect(connectionStatus({ ...item, consentExpiresAt: "2025-01-01T00:00:00Z" }, now)).toBe(
      "expired",
    );
  });

  it("converte conta corrente e cartão (reais para centavos, número mascarado)", () => {
    expect(mapAccount(checking, "Nubank")).toMatchObject({
      type: "checking",
      balanceCents: 150050,
      maskedNumber: "•••• 3450",
      overdraftLimitCents: 100000,
      creditLimitCents: null,
      cardBrand: null,
    });
    expect(mapAccount(card, "Nubank")).toMatchObject({
      type: "credit_card",
      name: "BANCO EXEMPLO MASTERCARD BLACK",
      maskedNumber: "•••• 8670",
      balanceCents: 120950,
      creditLimitCents: 300000,
      availableCreditCents: 200000,
      minimumPaymentCents: 16190,
      billClosesOn: "2022-01-03",
      billDueOn: "2022-01-10",
      cardBrand: "MASTERCARD",
      overdraftLimitCents: null,
    });
  });

  it("guarda contas que o Guará ainda não mostra, sem quebrar", () => {
    expect(mapAccount({ ...checking, subtype: "LOAN_ACCOUNT" }, "Nubank").type).toBe("loan");
    expect(mapAccount({ ...checking, subtype: "CASH_ACCOUNT" }, "Nubank").type).toBe("other");
    expect(
      mapAccount({ ...checking, balance: null, balanceAvailable: false }, "Nubank").balanceCents,
    ).toBeNull();
  });

  it("converte a fatura do cartão", () => {
    expect(
      mapBill({
        id: "05c693bf-c196-47ea-a28c-8251d6bb8a06",
        dueDate: "2023-07-20T00:00:00",
        totalAmount: 500,
        totalAmountCurrencyCode: "BRL",
        minimumPaymentAmount: 50,
        allowsInstallments: true,
        financeCharges: [{ amount: 20.51 }],
      }),
    ).toEqual({
      providerBillId: "05c693bf-c196-47ea-a28c-8251d6bb8a06",
      dueOn: "2023-07-20",
      totalCents: 50000,
      minimumPaymentCents: 5000,
      currency: "BRL",
      allowsInstallments: true,
      financeChargesCents: 2051,
    });
  });

  it("converte transação: valor positivo, sentido, dia e status", () => {
    expect(mapTransaction(debit, { type: "checking", currency: "BRL" })).toMatchObject({
      providerTransactionId: debit.id,
      occurredOn: "2020-10-15",
      amountCents: 21245,
      direction: "debit",
      kind: "purchase",
      status: "posted",
      originalCurrency: null,
      providerCategory: "Fixed Income Investment",
    });
    expect(
      mapTransaction({ ...debit, status: "PENDING" }, { type: "checking", currency: "BRL" })
        ?.status,
    ).toBe("pending");
  });

  it("guarda moeda e valor originais da compra em dólar", () => {
    const netflix: MalvoTransactionRaw = {
      ...debit,
      id: "05c693bf",
      description: "PAGO NETFLIX SERV",
      currencyCode: "USD",
      amount: -58,
      amountInAccountCurrency: -298.19,
      category: "Video streaming",
      categoryId: "09010000",
      merchant: { name: "Netflix" },
    };
    expect(mapTransaction(netflix, { type: "credit_card", currency: "BRL" })).toMatchObject({
      amountCents: 29819,
      originalCurrency: "USD",
      originalAmountCents: 5800,
      merchantName: "Netflix",
      providerCategoryId: "09010000",
      kind: "purchase",
    });
    // Sem o valor convertido não dá para somar em reais: fica de fora.
    expect(
      mapTransaction(
        { ...netflix, amountInAccountCurrency: null },
        { type: "credit_card", currency: "BRL" },
      ),
    ).toBeNull();
  });

  it("guarda a parcela da compra no cartão e a fatura dela", () => {
    const installment: MalvoTransactionRaw = {
      ...debit,
      id: "ff9ed929",
      description: "MERCADOLIVRE*2PRODUTOS",
      amount: -159.2,
      creditCardMetadata: {
        totalAmount: 320,
        totalInstallments: 2,
        installmentNumber: 2,
        purchaseDate: "2020-09-14T00:00:00.000Z",
        payeeMCC: 1234,
        billId: "abced929-edc4-408c-a959-d51f79ab1123",
      },
    };
    expect(mapTransaction(installment, { type: "credit_card", currency: "BRL" })).toMatchObject({
      amountCents: 15920,
      installmentNumber: 2,
      installmentTotal: 2,
      purchaseTotalCents: 32000,
      purchasedOn: "2020-09-14",
      merchantMcc: 1234,
      billProviderId: "abced929-edc4-408c-a959-d51f79ab1123",
    });
  });

  it("pula lançamento de valor zero", () => {
    expect(
      mapTransaction({ ...debit, amount: 0 }, { type: "checking", currency: "BRL" }),
    ).toBeNull();
  });

  it("decide a natureza: compra, estorno, receita e pagamento de fatura", () => {
    const of = (
      type: "DEBIT" | "CREDIT",
      description: string,
      account: "checking" | "credit_card",
    ) => mapTransaction({ ...debit, type, description }, { type: account, currency: "BRL" })?.kind;
    expect(of("CREDIT", "ESTORNO LOJA", "credit_card")).toBe("refund");
    expect(of("CREDIT", "PAGAMENTO RECEBIDO", "credit_card")).toBe("card_bill_payment");
    expect(of("CREDIT", "SALARIO", "checking")).toBe("income");
    expect(of("DEBIT", "PAGTO FATURA CARTAO", "checking")).toBe("card_bill_payment");
  });

  it("acha a categoria do Guará pela equivalência exata ou pela raiz", () => {
    const map = new Map<string, string | null>([
      ["05000000", "transfers"],
      ["11010000", "restaurants"],
    ]);
    expect(resolveCategory("11010000", map)).toBe("restaurants");
    expect(resolveCategory("05080000", map)).toBe("transfers");
    expect(resolveCategory("99010000", map)).toBeNull();
    expect(resolveCategory(null, map)).toBeNull();
  });

  it("mascara só os 4 últimos dígitos", () => {
    expect(maskAccountNumber("xxxx8670")).toBe("•••• 8670");
    expect(maskAccountNumber("12")).toBeNull();
  });
});

describe("Malvo → investimentos", () => {
  const fund: MalvoInvestmentRaw = {
    id: "f77eccf4-7714-498e-92a9-1bebe70335d9",
    code: "12.345.678/0001-00",
    name: "Bahia AM Advisory FIC de FIM",
    balance: 1359.39,
    currencyCode: "BRL",
    type: "MUTUAL_FUND",
    subtype: "MULTIMARKET_FUND",
    value: 500,
    quantity: 3,
    amount: 1500,
    amountOriginal: 1000,
    date: "2020-07-19T18:27:41.802Z",
    status: "ACTIVE",
  };
  const cdb: MalvoInvestmentRaw = {
    id: "2a96b873-53bb-4d16-a3d8-385a57e78d7e",
    code: "0001-02",
    name: "CDB1194KL0Z - BANCO MAXIMA S/A",
    balance: 2000,
    currencyCode: "BRL",
    type: "FIXED_INCOME",
    subtype: "CDB",
    amount: 2500,
    amountOriginal: 1000,
    date: "2020-07-19T18:27:41.802Z",
    rate: 110,
    rateType: "CDI",
    fixedAnnualRate: 10.5,
    issuer: "Banco Exemplo S.A.",
    issueDate: "2020-07-19T18:27:41.802Z",
    purchaseDate: "2020-07-15T10:00:00.000Z",
    dueDate: "2028-01-15T00:00:00",
    status: "ACTIVE",
  };

  it("converte fundo com cotas, custo exato e valor de mercado", () => {
    expect(mapInvestment(fund, "2026-11-05")).toMatchObject({
      assetClass: "alternatives",
      instrumentType: "fund",
      symbol: null,
      quantity: "3",
      averagePriceCents: 33333,
      costCents: 100000,
      marketValueCents: 135939,
      marketValueOn: "2020-07-19",
      unitPrice: "500",
      source: "malvo",
      externalId: fund.id,
      providerType: "MUTUAL_FUND",
      providerSubtype: "MULTIMARKET_FUND",
    });
  });

  it("converte CDB sem quantidade: 1 unidade ao custo, taxa, emissor e vencimento", () => {
    expect(mapInvestment(cdb, "2026-11-05")).toMatchObject({
      assetClass: "fixed_income",
      instrumentType: "cdb",
      risk: "low",
      quantity: "1",
      averagePriceCents: 100000,
      costCents: 100000,
      marketValueCents: 200000,
      ratePct: "110",
      rateIndex: "cdi",
      fixedAnnualRatePct: "10.5",
      issuer: "Banco Exemplo S.A.",
      issuedOn: "2020-07-19",
      purchasedOn: "2020-07-15",
      maturesOn: "2028-01-15",
      country: "BR",
    });
  });

  it("guarda a cota de fundo com todas as casas", () => {
    expect(
      mapInvestment({ ...fund, value: 1.23456789, quantity: 1000 }, "2026-11-05"),
    ).toMatchObject({ unitPrice: "1.23456789", quantity: "1000", costCents: 100000 });
  });

  it("reconhece ação pelo ticker e previdência pelo tipo", () => {
    expect(
      mapInvestment({ ...fund, type: "EQUITY", subtype: "STOCK", code: "petr4" }, "2026-11-05"),
    ).toMatchObject({ instrumentType: "stock", assetClass: "equities", symbol: "PETR4" });
    expect(
      mapInvestment({ ...fund, type: "SECURITY", subtype: "RETIREMENT" }, "2026-11-05"),
    ).toMatchObject({ instrumentType: "pension", assetClass: "fixed_income" });
  });

  it("converte as movimentações e pula portabilidade sem valor", () => {
    expect(
      mapInvestmentMovement({
        id: "f24f7eec",
        type: "BUY",
        amount: 110000,
        quantity: 100,
        date: "2021-09-01T00:00:00.000Z",
        tradeDate: "2021-09-01T00:00:00.000Z",
      }),
    ).toEqual({
      kind: "contribution",
      amountCents: 11000000,
      quantity: "100",
      occurredOn: "2021-09-01",
      externalId: "f24f7eec",
    });
    const of = (type: string) =>
      mapInvestmentMovement({
        id: type,
        type,
        amount: 40.61,
        quantity: null,
        date: "2021-09-01T00:00:00.000Z",
        tradeDate: null,
      })?.kind;
    expect(["SELL", "TAX", "INTEREST", "AMORTIZATION"].map(of)).toEqual([
      "redemption",
      "tax",
      "interest",
      "amortization",
    ]);
    expect(
      mapInvestmentMovement({
        id: "t",
        type: "TRANSFER",
        amount: null,
        quantity: null,
        date: "2021-09-01T00:00:00.000Z",
        tradeDate: null,
      }),
    ).toBeNull();
  });
});
