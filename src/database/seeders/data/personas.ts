import type { BankingProfile, PortfolioProfile } from "./profiles";
import { DEFAULT_BANKING_PROFILE, DEFAULT_PORTFOLIO_PROFILE } from "./profiles";

/*
 * Usuários fictícios para ver o app de vários ângulos (`pnpm db:seed:personas`): renda, gastos,
 * tempo de histórico, carteira e plano diferentes. Tudo inventado: nomes, e-mails (`@guara.test`),
 * CPFs com dígitos válidos mas sem dono, valores e estabelecimentos. As datas acompanham o dia em
 * que o seed roda; a semente fixa de cada persona faz o resto sair igual a cada execução.
 * Os dados respeitam os limites do plano de cada uma (tetos, alertas, metas, conexões); o que o
 * plano esconde (histórico além dos meses liberados) existe no banco, para ver o bloqueio.
 */

export const PERSONA_PASSWORD = "guara-dev-123";
export const PERSONA_EMAIL_DOMAIN = "guara.test";

export interface Persona {
  key: string;
  name: string;
  email: string;
  /** Celular em E.164. */
  phone: string;
  /** Dígitos verificadores calculados em `cpfFrom`; sem dono real. */
  cpf: string;
  /** Uma linha: quem é, para a lista do `--list` e a documentação. */
  story: string;
  plan: "basic" | "plus" | "pro";
  billingPeriod: "monthly" | "annual";
  seed: number;
  /** `none`: nenhuma etapa do onboarding concluída (o app o leva ao início do fluxo). */
  onboarding: "complete" | "none";
  /** `null`: nenhum banco conectado (telas de "conecte seus bancos"). */
  banking: BankingProfile | null;
  /** `null`: nenhum investimento, bem, meta, alerta nem simulação. */
  portfolio: PortfolioProfile | null;
  /** Conversas de exemplo com o Lobo Guará. */
  conversations: number;
  /** Uso do mês no plano. */
  usage: { aiQuestions: number; simulationRuns: number };
  notifications: {
    push: boolean;
    email: boolean;
    budget: boolean;
    price: boolean;
    unusual: boolean;
  };
}

/**
 * CPF com os dois dígitos verificadores corretos a partir de 9 dígitos-base. Não use as bases dos
 * CPFs dos testes e2e (`test/me.e2e-spec.ts`): o CPF é único por conta e o banco local é o mesmo.
 */
export function cpfFrom(base: string): string {
  const digits = base.split("").map(Number);
  const check = (length: number) => {
    const sum = digits
      .slice(0, length)
      .reduce((total, digit, index) => total + digit * (length + 1 - index), 0);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  digits.push(check(9));
  digits.push(check(10));
  return digits.join("");
}

const email = (local: string) => `${local}@${PERSONA_EMAIL_DOMAIN}`;
const banking = (profile: Partial<BankingProfile>): BankingProfile => ({
  ...DEFAULT_BANKING_PROFILE,
  ...profile,
});
const portfolio = (profile: Partial<PortfolioProfile>): PortfolioProfile => ({
  ...DEFAULT_PORTFOLIO_PROFILE,
  ...profile,
});
const allOn = { push: true, email: true, budget: true, price: true, unusual: true };

export const PERSONAS: readonly Persona[] = [
  {
    key: "marina",
    name: "Marina Duarte",
    email: email("marina.duarte"),
    phone: "+5511987650001",
    cpf: cpfFrom("283746591"),
    story:
      "Analista de marketing de 31 anos, CLT, aluguel. Dois anos de histórico, guarda todo mês e investe com perfil moderado. O usuário 'típico', com tudo preenchido.",
    plan: "pro",
    billingPeriod: "annual",
    seed: 1101,
    onboarding: "complete",
    banking: banking({
      months: 24,
      sideIncome: false,
      incomeRange: [8_600, 9_400],
      rent: [2_200, 2_500],
      condo: [450, 560],
      health: [330, 420],
      car: false,
      intensity: 0.8,
      spend: 0.61,
      subscriptions: [4, 6],
      trips: 1,
      bigPurchases: 1,
      saving: [700, 1_300],
      investing: [900, 1_800],
    }),
    portfolio: portfolio({
      scale: 1,
      months: 24,
      fixedCount: [6, 8],
      quotedCount: [7, 10],
      belongings: "none",
      risk: "moderate",
      age: [30, 32],
    }),
    conversations: 5,
    usage: { aiQuestions: 18, simulationRuns: 6 },
    notifications: allOn,
  },
  {
    key: "rafael",
    name: "Rafael Nogueira",
    email: email("rafael.nogueira"),
    phone: "+5511987650002",
    cpf: cpfFrom("671928354"),
    story:
      "Engenheiro de software sênior de 38 anos, renda alta, apartamento financiado e carteira grande e arrojada (muitas ações e FIIs). Dois anos de histórico, gasta e investe muito.",
    plan: "pro",
    billingPeriod: "annual",
    seed: 1102,
    onboarding: "complete",
    banking: banking({
      months: 24,
      sideIncome: false,
      incomeRange: [22_000, 26_500],
      housing: "mortgage",
      rent: [5_000, 5_800],
      condo: [850, 1_200],
      health: [1_000, 1_300],
      intensity: 1,
      spend: 0.62,
      subscriptions: [8, 10],
      trips: 3,
      bigPurchases: 1,
      saving: [3_000, 5_500],
      investing: [7_000, 13_000],
    }),
    portfolio: portfolio({
      scale: 3.5,
      months: 24,
      fixedCount: [7, 8],
      quotedCount: [13, 17],
      belongings: "default",
      homeDebt: 0.95,
      risk: "bold",
      age: [37, 39],
    }),
    conversations: 6,
    usage: { aiQuestions: 52, simulationRuns: 14 },
    notifications: allOn,
  },
  {
    key: "camila",
    name: "Camila Bastos",
    email: email("camila.bastos"),
    phone: "+5511987650003",
    cpf: cpfFrom("846193027"),
    story:
      "Designer freelancer de 28 anos, renda irregular (alguns meses fracos), pede muito delivery, sem carro. Um ano de histórico, carteira pequena e poucas metas.",
    plan: "plus",
    billingPeriod: "monthly",
    seed: 1103,
    onboarding: "complete",
    banking: banking({
      months: 12,
      income: "freelance",
      incomeRange: [4_800, 8_200],
      raise: false,
      thirteenth: false,
      rent: [1_500, 1_800],
      condo: [200, 320],
      health: null,
      car: false,
      intensity: 1,
      spend: 0.47,
      subscriptions: [5, 7],
      trips: 0,
      bigPurchases: 1,
      pets: 0.3,
      saving: [100, 350],
      investing: [100, 400],
    }),
    portfolio: portfolio({
      scale: 0.35,
      months: 12,
      fixedCount: [3, 4],
      quotedCount: [2, 4],
      belongings: "none",
      goals: 3,
      priceAlerts: 3,
      budgets: 6,
      simulations: 3,
      risk: "moderate",
      age: [27, 29],
    }),
    conversations: 3,
    usage: { aiQuestions: 9, simulationRuns: 4 },
    notifications: { ...allOn, email: false },
  },
  {
    key: "antonio",
    name: "Antônio Ferraz",
    email: email("antonio.ferraz"),
    phone: "+5511987650004",
    cpf: cpfFrom("392617485"),
    story:
      "Aposentado de 68 anos, benefício do INSS, casa quitada, um banco só. Gasta pouco, concentra em renda fixa, perfil conservador. Tem dois anos de histórico, mas o plano Plus mostra só 12 meses.",
    plan: "plus",
    billingPeriod: "annual",
    seed: 1104,
    onboarding: "complete",
    banking: banking({
      sideIncome: false,
      months: 24,
      banks: 1,
      income: "pension",
      incomeRange: [6_200, 6_600],
      raise: true,
      housing: "own",
      condo: null,
      health: [820, 1_050],
      intensity: 0.8,
      spend: 0.59,
      subscriptions: [2, 4],
      trips: 1,
      bigPurchases: 0,
      pets: 0.9,
      saving: [450, 900],
      investing: [600, 1_400],
      consentDays: 25,
    }),
    portfolio: portfolio({
      scale: 2,
      months: 24,
      fixedCount: [7, 8],
      quotedCount: [2, 4],
      belongings: "home-only",
      homeDebt: 0,
      goals: 3,
      priceAlerts: 4,
      budgets: 5,
      simulations: 3,
      risk: "conservative",
      age: [67, 69],
    }),
    conversations: 4,
    usage: { aiQuestions: 7, simulationRuns: 2 },
    notifications: { push: false, email: true, budget: true, price: false, unusual: true },
  },
  {
    key: "lucas",
    name: "Lucas Pereira",
    email: email("lucas.pereira"),
    phone: "+5511987650005",
    cpf: cpfFrom("715384296"),
    story:
      "Estagiário de 21 anos, mora com os pais, renda pequena e tudo no cartão. Plano Básico: um ano de dados, mas só 3 meses liberados, sem metas nem simulações salvas, 2 tetos e 2 alertas.",
    plan: "basic",
    billingPeriod: "monthly",
    seed: 1105,
    onboarding: "complete",
    banking: banking({
      sideIncome: false,
      months: 12,
      banks: 1,
      savings: false,
      income: "allowance",
      incomeRange: [1_700, 2_100],
      raise: false,
      thirteenth: false,
      housing: "family",
      condo: null,
      health: null,
      car: false,
      intensity: 1,
      spend: 0.28,
      subscriptions: [3, 5],
      trips: 0,
      bigPurchases: 0,
      pets: 0.1,
      saving: null,
      investing: [40, 160],
    }),
    portfolio: portfolio({
      scale: 0.12,
      months: 12,
      fixedCount: [1, 2],
      quotedCount: [0, 0],
      belongings: "none",
      goals: 0,
      priceAlerts: 0,
      budgets: 2,
      simulations: 0,
      risk: "conservative",
      age: [21, 22],
    }),
    conversations: 2,
    usage: { aiQuestions: 20, simulationRuns: 1 },
    notifications: { ...allOn, email: false },
  },
  {
    key: "juliana",
    name: "Juliana Almeida",
    email: email("juliana.almeida"),
    phone: "+5511987650006",
    cpf: cpfFrom("258941673"),
    story:
      "Professora de 41 anos, casada, dois filhos na escola, casa financiada e duas rendas na família. Mercado e escola pesam no orçamento. Dois anos de histórico, perfil moderado.",
    plan: "pro",
    billingPeriod: "monthly",
    seed: 1106,
    onboarding: "complete",
    banking: banking({
      sideIncome: false,
      months: 24,
      income: "salary",
      incomeRange: [7_200, 8_000],
      partnerIncome: [8_400, 9_200],
      housing: "mortgage",
      rent: [3_400, 3_900],
      condo: null,
      health: [1_500, 1_900],
      school: [1_650, 2_100],
      intensity: 1.05,
      spend: 0.73,
      subscriptions: [5, 7],
      trips: 2,
      bigPurchases: 2,
      pets: 0.8,
      saving: [800, 1_600],
      investing: [1_200, 2_400],
    }),
    portfolio: portfolio({
      scale: 1.3,
      months: 24,
      fixedCount: [6, 8],
      quotedCount: [4, 7],
      belongings: "default",
      homeDebt: 0.95,
      risk: "moderate",
      age: [40, 42],
    }),
    conversations: 5,
    usage: { aiQuestions: 31, simulationRuns: 9 },
    notifications: allOn,
  },
  {
    key: "beatriz",
    name: "Beatriz Campos",
    email: email("beatriz.campos"),
    phone: "+5511987650007",
    cpf: cpfFrom("934716258"),
    story:
      "Dona de uma loja online (MEI), 34 anos. Os recebimentos de clientes variam muito de um mês para o outro e há imposto do MEI todo mês. Um ano de histórico, carteira média.",
    plan: "plus",
    billingPeriod: "annual",
    seed: 1107,
    onboarding: "complete",
    banking: banking({
      months: 12,
      income: "business",
      incomeRange: [9_000, 17_500],
      raise: false,
      thirteenth: false,
      rent: [1_800, 2_200],
      condo: [300, 420],
      health: [450, 600],
      intensity: 1.05,
      spend: 1.05,
      subscriptions: [5, 8],
      trips: 1,
      bigPurchases: 1,
      saving: [500, 1_400],
      investing: [1_500, 4_500],
    }),
    portfolio: portfolio({
      scale: 1.1,
      months: 12,
      fixedCount: [5, 7],
      quotedCount: [5, 8],
      belongings: "none",
      // O Plus tem 4 metas.
      goals: 4,
      priceAlerts: 6,
      budgets: 6,
      risk: "moderate",
      age: [33, 35],
    }),
    conversations: 4,
    usage: { aiQuestions: 27, simulationRuns: 5 },
    notifications: allOn,
  },
  {
    key: "helena",
    name: "Helena Quintana",
    email: email("helena.quintana"),
    phone: "+5511987650008",
    cpf: cpfFrom("467283915"),
    story:
      "Recém-formada de 24 anos, acabou de conectar o banco: só 3 meses de histórico. Plano Básico, um banco, 2 tetos, quase nenhum investimento, sem metas.",
    plan: "basic",
    billingPeriod: "monthly",
    seed: 1108,
    onboarding: "complete",
    banking: banking({
      sideIncome: false,
      months: 3,
      banks: 1,
      savings: true,
      incomeRange: [3_800, 4_300],
      raise: false,
      thirteenth: false,
      rent: [1_100, 1_400],
      condo: null,
      health: null,
      car: false,
      intensity: 0.9,
      spend: 0.36,
      subscriptions: [3, 5],
      trips: 0,
      bigPurchases: 0,
      pets: 0.2,
      saving: [150, 350],
      investing: null,
    }),
    portfolio: portfolio({
      scale: 0.1,
      months: 6,
      fixedCount: [1, 2],
      quotedCount: [0, 0],
      belongings: "none",
      goals: 0,
      priceAlerts: 0,
      budgets: 2,
      simulations: 0,
      risk: "conservative",
      age: [23, 25],
    }),
    conversations: 1,
    usage: { aiQuestions: 3, simulationRuns: 0 },
    notifications: allOn,
  },
  {
    key: "tiago",
    name: "Tiago Ramos",
    email: email("tiago.ramos"),
    phone: "+5511987650009",
    cpf: cpfFrom("182659473"),
    story:
      "Acabou de criar a conta: escolheu o plano Básico, mas ainda não conectou nenhum banco nem fez o onboarding. Serve para ver as telas de usuário novo, sem dados.",
    plan: "basic",
    billingPeriod: "monthly",
    seed: 1109,
    onboarding: "none",
    banking: null,
    portfolio: null,
    conversations: 0,
    usage: { aiQuestions: 0, simulationRuns: 0 },
    notifications: allOn,
  },
];

export function findPersona(key: string): Persona | undefined {
  return PERSONAS.find((persona) => persona.key === key.toLowerCase());
}
