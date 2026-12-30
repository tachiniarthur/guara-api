import { dayIn } from "./banking-ledger";
import type { BankingContext } from "./household";

const SUMMER_MONTHS = [12, 1, 2, 3];

const monthNumberOf = (month: string) => Number(month.slice(5));

/** O que se paga todo mês na conta corrente: moradia, contas, saúde, escola, carro e tarifas. */
export function addMonthlyBills(ctx: BankingContext, month: string): void {
  addHousing(ctx, month);
  addPhoneAndInternet(ctx, month);
  addHealthAndSchool(ctx, month);
  addCarFeesAndTaxes(ctx, month);
}

function addHousing({ ledger, random, profile, household }: BankingContext, month: string): void {
  if (profile.housing === "rent" || profile.housing === "mortgage") {
    const isRent = profile.housing === "rent";
    ledger.payment({
      account: "a-checking",
      occurredOn: dayIn(month, 10),
      amountCents: household.rentCents,
      description: isRent
        ? "ALUGUEL APTO IMOBILIARIA CASA BOA"
        : "PRESTACAO FINANCIAMENTO IMOBILIARIO",
      providerCategory: "moradia",
      merchantName: isRent ? "Imobiliária Casa Boa" : "Financiamento Imobiliário",
      time: [9, 12],
    });
  }
  if (profile.condo) {
    ledger.payment({
      account: "a-checking",
      occurredOn: dayIn(month, 10),
      amountCents: household.condoCents + random.reais(-30, 60),
      description: "CONDOMINIO EDIF JARDINS",
      providerCategory: "moradia",
      merchantName: "Condomínio Edifício Jardins",
      time: [9, 15],
    });
  }
  if (profile.housing === "family") return;
  const isSummer = SUMMER_MONTHS.includes(monthNumberOf(month));
  ledger.payment({
    account: "a-checking",
    occurredOn: dayIn(month, 15),
    amountCents: isSummer ? random.reais(210, 420) : random.reais(130, 260),
    description: "CONTA DE LUZ ENERGIA SUL",
    providerCategory: "contas e servicos",
    merchantName: "Energia Sul",
    time: [10, 4],
  });
  ledger.payment({
    account: "a-checking",
    occurredOn: dayIn(month, 16),
    amountCents: random.reais(70, 160),
    description: "CONTA DE AGUA SANEAR",
    providerCategory: "contas e servicos",
    merchantName: "Sanear",
    time: [10, 6],
  });
}

function addPhoneAndInternet(
  { ledger, random, secondaryChecking }: BankingContext,
  month: string,
): void {
  ledger.payment({
    account: secondaryChecking,
    occurredOn: dayIn(month, 20),
    amountCents: random.reais(99.9, 149.9),
    description: "INTERNET FIBRA VELOZ",
    providerCategory: "contas e servicos",
    merchantName: "Fibra Veloz",
    time: [11, 0],
  });
  ledger.payment({
    account: secondaryChecking,
    occurredOn: dayIn(month, 22),
    amountCents: random.reais(49.9, 89.9),
    description: "TELEFONIA CELULAR PLANO",
    providerCategory: "contas e servicos",
    merchantName: "Telefonia Celular",
    time: [11, 2],
  });
}

function addHealthAndSchool(
  { ledger, random, profile, household }: BankingContext,
  month: string,
): void {
  if (profile.health) {
    ledger.payment({
      account: "a-checking",
      occurredOn: dayIn(month, 8),
      amountCents: household.healthCents,
      description: "PLANO DE SAUDE VIDA PLENA",
      providerCategory: "saude",
      merchantName: "Vida Plena",
      time: [8, 40],
    });
  }
  if (!profile.school) return;
  ledger.payment({
    account: "a-checking",
    occurredOn: dayIn(month, 5),
    amountCents: household.schoolCents,
    description: "MENSALIDADE ESCOLA COLEGIO HORIZONTE",
    providerCategory: "educacao",
    merchantName: "Colégio Horizonte",
    time: [9, 20],
  });
  // Material escolar no começo do ano.
  if (monthNumberOf(month) <= 2) {
    ledger.purchase({
      account: ledger.card(),
      occurredOn: dayIn(month, random.int(8, 20)),
      amountCents: random.reais(380, 920),
      description: "LIVRARIA MATERIAL ESCOLAR",
      providerCategory: "educacao",
      hours: [10, 19],
    });
  }
}

function addCarFeesAndTaxes({ ledger, random, profile }: BankingContext, month: string): void {
  const monthNumber = monthNumberOf(month);
  if (profile.car) {
    ledger.payment({
      account: "a-checking",
      occurredOn: dayIn(month, 14),
      amountCents: random.reais(160, 430),
      description: "SEGURO AUTO PORTO MAR",
      providerCategory: "transporte",
      merchantName: "Porto Mar Seguros",
      time: [8, 50],
    });
  }
  ledger.add(
    {
      account: "a-checking",
      occurredOn: dayIn(month, 2),
      amountCents: random.reais(19.9, 44.9),
      description: "TARIFA PACOTE SERVICOS",
      providerCategory: "tarifas bancarias",
      time: [6, 10],
    },
    { direction: "debit", kind: "fee" },
  );
  const ownsHome = profile.housing === "own" || profile.housing === "mortgage";
  if (ownsHome && monthNumber >= 2 && monthNumber <= 11) {
    ledger.payment({
      account: "a-checking",
      occurredOn: dayIn(month, 12),
      amountCents: random.reais(120, 260),
      description: "IPTU PARCELA PREFEITURA",
      providerCategory: "impostos",
      time: [9, 30],
    });
  }
  if (profile.car && monthNumber === 1) {
    ledger.payment({
      account: "a-checking",
      occurredOn: dayIn(month, 20),
      amountCents: random.reais(1_400, 3_200),
      description: "IPVA COTA UNICA",
      providerCategory: "impostos",
      time: [9, 30],
    });
  }
}
