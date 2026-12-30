import type { BankingProfile, IncomeKind } from "../profiles";
import { CLIENTS, PEOPLE } from "./banking.catalog";
import { dayIn, merchantNameFrom, splitCents } from "./banking-ledger";
import type { BankingContext } from "./household";

type FixedIncomeKind = Extract<IncomeKind, "salary" | "pension" | "allowance">;

/** As duas parcelas do 13º, pelo mês em que caem. */
const THIRTEENTH_INSTALLMENTS: Record<string, { order: string; day: number } | undefined> = {
  "11": { order: "1A", day: 28 },
  "12": { order: "2A", day: 18 },
};

const isFixedIncome = (income: IncomeKind): income is FixedIncomeKind =>
  income === "salary" || income === "pension" || income === "allowance";

/** O que entra no mês: renda principal, do cônjuge, freelas, Pix avulsos e a poupança. */
export function addMonthlyIncome(ctx: BankingContext, month: string, salaryCents: number): void {
  const { profile } = ctx;
  if (isFixedIncome(profile.income)) addSalary(ctx, month, salaryCents, profile.income);
  else addIrregularIncome(ctx, month);
  if (ctx.household.partnerIncomeCents > 0) addPartnerIncome(ctx, month);
  addSideIncome(ctx, month);
  if (profile.savings) {
    ctx.ledger.income({
      account: "a-savings",
      occurredOn: dayIn(month, 1),
      amountCents: ctx.random.reais(18, 140),
      description: "RENDIMENTO POUPANCA",
      providerCategory: "renda",
      time: [6, 0],
    });
  }
}

/** Salário, estágio ou benefício, com o 13º em duas parcelas. */
function addSalary(
  { ledger, profile, household: { employer } }: BankingContext,
  month: string,
  salaryCents: number,
  income: FixedIncomeKind,
): void {
  const isPension = income === "pension";
  const providerCategory = isPension ? "renda" : "salario";
  const payer = isPension ? "INSS" : employer;
  const description = {
    salary: `PAGTO SALARIO ${employer}`,
    allowance: `PAGTO ESTAGIO ${employer}`,
    pension: "INSS BENEFICIO APOSENTADORIA",
  }[income];
  ledger.income({
    account: "a-checking",
    occurredOn: dayIn(month, isPension ? 3 : 5),
    amountCents: salaryCents,
    description,
    providerCategory,
    merchantName: isPension ? "INSS" : merchantNameFrom(employer),
    time: [7, 30],
  });
  if (!profile.thirteenth) return;
  const installment = THIRTEENTH_INSTALLMENTS[month.slice(5)];
  if (!installment) return;
  ledger.income({
    account: "a-checking",
    occurredOn: dayIn(month, installment.day),
    amountCents: Math.round(salaryCents / 2),
    description: `${installment.order} PARCELA 13 SALARIO ${payer}`,
    providerCategory,
    time: [8, 0],
  });
}

const middleOf = ({ incomeRange }: BankingProfile) => (incomeRange[0] + incomeRange[1]) / 2;

/** Autônomo e empresa: recebimentos irregulares de clientes; de vez em quando, um mês fraco. */
function addIrregularIncome({ ledger, random, profile }: BankingContext, month: string): void {
  const middle = middleOf(profile);
  const isSlowMonth = random.chance(0.22);
  const total = Math.round(random.reais(middle * 0.7, middle * 1.3) * (isSlowMonth ? 0.35 : 1));
  const jobs = isSlowMonth ? random.int(1, 2) : random.int(2, 4);
  splitCents(total, jobs).forEach((cents, i) => {
    const client = random.pick(CLIENTS);
    ledger.income({
      account: "a-checking",
      occurredOn: dayIn(month, Math.min(5 + i * 7 + random.int(0, 4), 28)),
      amountCents: Math.max(Math.round(cents * (0.8 + random.next() * 0.4)), 5_000),
      description: `PIX RECEBIDO ${client.toUpperCase()}`,
      providerCategory: "renda",
      merchantName: client,
      hours: [9, 19],
    });
  });
  if (profile.income === "business") {
    ledger.payment({
      account: "a-checking",
      occurredOn: dayIn(month, 20),
      amountCents: random.reais(71, 82),
      description: "DAS MEI SIMPLES NACIONAL",
      providerCategory: "impostos",
      merchantName: "Receita Federal",
      time: [10, 0],
    });
  }
}

/** O cônjuge recebe no outro banco e manda a maior parte para a conta da casa. */
function addPartnerIncome(
  { ledger, random, bankNames, secondaryChecking, household }: BankingContext,
  month: string,
): void {
  const received = Math.round(household.partnerIncomeCents * (0.97 + random.next() * 0.06));
  ledger.income({
    account: secondaryChecking,
    occurredOn: dayIn(month, 6),
    amountCents: received,
    description: `PIX RECEBIDO ${household.partnerName.toUpperCase()}`,
    providerCategory: "salario",
    merchantName: household.partnerName,
    time: [8, 15],
  });
  ledger.transfer({
    from: secondaryChecking,
    to: "a-checking",
    occurredOn: dayIn(month, 8),
    amountCents: Math.round(received * 0.88),
    sentDescription: `TRANSF PARA ${bankNames.main.toUpperCase()}`,
    receivedDescription: `TRANSF DE ${bankNames.other.toUpperCase()}`,
    time: [10, 0],
  });
}

/** Freela em alguns meses (só quem tem renda fixa) e Pix de conhecidos. */
function addSideIncome(
  { ledger, random, profile, household, secondaryChecking }: BankingContext,
  month: string,
): void {
  if (isFixedIncome(profile.income) && profile.sideIncome && household.freelanceMonths.has(month)) {
    const client = random.pick(CLIENTS);
    ledger.income({
      account: secondaryChecking,
      occurredOn: dayIn(month, random.int(8, 25)),
      amountCents: random.reais(800, 4_800),
      description: `PIX RECEBIDO ${client.toUpperCase()}`,
      providerCategory: "renda",
      merchantName: client,
      hours: [9, 19],
    });
  }
  for (let left = random.int(0, 3); left > 0; left -= 1) {
    const person = random.pick(PEOPLE);
    ledger.income({
      account: secondaryChecking,
      occurredOn: dayIn(month, random.int(1, 28)),
      amountCents: random.reais(25, 320),
      description: `PIX RECEBIDO ${person.toUpperCase()}`,
      providerCategory: "renda",
      merchantName: person,
      hours: [8, 23],
    });
  }
}
