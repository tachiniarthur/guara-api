/*
 * Perfis que parametrizam os geradores de dados fictícios. O perfil padrão reproduz o seed
 * original (`pnpm db:seed`); as personas (`personas.ts`) trocam só o que as diferencia: de onde
 * vem a renda, quanto custa morar, quanto se gasta no dia a dia, quanto tempo de histórico há e
 * o tamanho e o estilo da carteira.
 */

export type IncomeKind = "salary" | "freelance" | "pension" | "allowance" | "business";
export type HousingKind = "rent" | "own" | "mortgage" | "family";

export interface BankingProfile {
  /** Meses de histórico até hoje (3 a 24). */
  months: number;
  /** 1 banco (só a conta e o cartão do banco A) ou 2. */
  banks: 1 | 2;
  /** Conta poupança no banco A. */
  savings: boolean;
  income: IncomeKind;
  /** Renda mensal em reais: salário, benefício, mesada ou média dos recebimentos. */
  incomeRange: [number, number];
  /** Renda fixa do cônjuge (Pix todo mês), em reais; `null` = sem. */
  partnerIncome: [number, number] | null;
  /** Freelas e Pix avulsos além do salário, em alguns meses (renda fixa só). */
  sideIncome: boolean;
  /** Reajuste de salário na metade do período. */
  raise: boolean;
  /** 13º salário em novembro e dezembro. */
  thirteenth: boolean;
  housing: HousingKind;
  /** Aluguel ou parcela do financiamento, em reais (ignorado se `own` ou `family`). */
  rent: [number, number];
  /** Condomínio, em reais; `null` = sem. */
  condo: [number, number] | null;
  /** Plano de saúde mensal, em reais; `null` = sem. */
  health: [number, number] | null;
  /** Mensalidade escolar mensal, em reais; `null` = sem. */
  school: [number, number] | null;
  /** Carro: IPVA, seguro, combustível e estacionamento (sem carro, mais corridas de app). */
  car: boolean;
  /** Multiplica a quantidade de compras do dia a dia (1 = como no seed original). */
  intensity: number;
  /** Multiplica o valor das compras do dia a dia (1 = como no seed original). */
  spend: number;
  /** Quantas assinaturas recorrentes no cartão. */
  subscriptions: [number, number];
  /** Viagens em 12 meses (proporcional ao histórico). */
  trips: number;
  /** Compras grandes parceladas no cartão. */
  bigPurchases: number;
  /** Chance mensal de gasto com pet. */
  pets: number;
  /** Transferência mensal para a poupança, em reais; `null` = não guarda. */
  saving: [number, number] | null;
  /** Aplicação mensal em investimentos, em reais, com 60% de chance; `null` = nenhuma. */
  investing: [number, number] | null;
  /** Compras fora do padrão nas últimas 2 semanas. */
  recentAnomalies: boolean;
  /** Dias até o consentimento do Open Finance vencer. */
  consentDays: number;
}

export const DEFAULT_BANKING_PROFILE: BankingProfile = {
  months: 12,
  banks: 2,
  savings: true,
  income: "salary",
  incomeRange: [7_500, 16_000],
  partnerIncome: null,
  sideIncome: true,
  raise: true,
  thirteenth: true,
  housing: "rent",
  rent: [1_900, 4_200],
  condo: [420, 950],
  health: [380, 1_100],
  school: null,
  car: true,
  intensity: 1,
  spend: 1,
  subscriptions: [6, 8],
  trips: 2,
  bigPurchases: 2,
  pets: 0.75,
  saving: [300, 1_500],
  investing: [500, 3_000],
  recentAnomalies: true,
  consentDays: 300,
};

export type RiskStyle = "conservative" | "moderate" | "bold";

export interface PortfolioProfile {
  /** Multiplica os aportes e, por isso, o tamanho da carteira (1 = seed original). */
  scale: number;
  /** Quantas posições de renda fixa e de ativos com ticker. */
  fixedCount: [number, number];
  quotedCount: [number, number];
  /** Meses de histórico dos aportes e das fotos do patrimônio (até 24). */
  months: number;
  /** Bens (imóvel e veículo). */
  belongings: "default" | "none" | "home-only";
  /** Quantas metas (das 5 do gerador: reserva, viagem, imóvel, outra e uma já atingida). */
  goals: number;
  /** Chance de o imóvel ter financiamento em aberto. */
  homeDebt: number;
  /** No máximo quantos alertas de preço (0 = nenhum). */
  priceAlerts: number;
  /** Respostas do questionário de perfil de investidor. */
  risk: RiskStyle | null;
  /** Idade: define as simulações de aposentadoria. */
  age: [number, number];
  /** No máximo quantos tetos de gasto, contando o total do mês (0 = nenhum). */
  budgets: number;
  /** Quantas simulações salvas, das 4 do gerador. */
  simulations: number;
}

export const DEFAULT_PORTFOLIO_PROFILE: PortfolioProfile = {
  scale: 1,
  fixedCount: [6, 8],
  quotedCount: [8, 12],
  months: 24,
  belongings: "default",
  goals: 5,
  homeDebt: 0.7,
  priceAlerts: 99,
  risk: null,
  age: [26, 45],
  budgets: 99,
  simulations: 4,
};
