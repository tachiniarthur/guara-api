import type { INestApplicationContext } from "@nestjs/common";
import type { Db } from "@/infra/database";
import type { SeedBanking } from "./data/banking/banking.types";
import { generateBanking } from "./data/banking/generate-banking";
import { generateConversations, type DemoConversation } from "./data/chat";
import { type Persona } from "./data/personas";
import { generateDemoPortfolio, type DemoPortfolioData } from "./data/portfolio";
import { DEFAULT_BANKING_PROFILE, type PortfolioProfile } from "./data/profiles";
import { createRandom, type Random } from "./data/random";

/**
 * Seeders no estilo do Laravel: cada um preenche uma parte do banco para um usuário e o
 * `DatabaseSeeder` chama todos na ordem. Rodam pelo `pnpm db:seed` (ver `src/scripts/seed.ts`),
 * nunca pela API. Os dados são sorteados (como o Faker das factories): a mesma semente
 * (`--seed`) dá o mesmo conjunto; sem ela, cada execução é diferente.
 */
export interface SeedContext {
  /** Conexão de serviço (sem RLS): o seeder grava direto, como uma migração. */
  db: Db;
  /** Para os seeders que usam serviços da API (categorização, detecção, simulações). */
  app: INestApplicationContext;
  userId: string;
  now: Date;
  /** Dia de hoje em São Paulo (YYYY-MM-DD). */
  today: string;
  random: Random;
  data: SeedData;
  /** Quem está sendo semeado, quando é uma persona (`pnpm db:seed:personas`). */
  persona?: Persona;
  /** Grava o CPF da persona (cifrado com a ENCRYPTION_KEY do ambiente). */
  withCpf?: boolean;
  log: (message: string) => void;
}

export interface SeedData {
  banking: SeedBanking;
  portfolio: DemoPortfolioData;
  conversations: DemoConversation[];
}

export interface Seeder {
  /** Nome usado no `--class` (ex.: `BankingSeeder`). */
  readonly name: string;
  run(ctx: SeedContext): Promise<void>;
}

/** Sem nada: nenhuma posição, bem, meta, alerta, simulação, teto nem foto do patrimônio. */
const NO_PORTFOLIO: PortfolioProfile = {
  scale: 1,
  fixedCount: [0, 0],
  quotedCount: [0, 0],
  months: 0,
  belongings: "none",
  goals: 0,
  homeDebt: 0,
  priceAlerts: 0,
  risk: null,
  age: [30, 30],
  budgets: 0,
  simulations: 0,
};

/**
 * Sorteia tudo de uma vez, na mesma ordem: a mesma semente dá sempre o mesmo conjunto. Com uma
 * persona, os perfis dela moldam os dados (e `null` deixa a parte vazia).
 */
export function generateSeedData(
  today: string,
  seed: number,
  persona?: Persona,
): { random: Random; data: SeedData } {
  const random = createRandom(seed);
  const banking =
    persona?.banking === null
      ? emptyBanking(today)
      : generateBanking(today, random, persona?.banking);
  const portfolio = generateDemoPortfolio(
    today,
    random,
    persona ? (persona.portfolio ?? NO_PORTFOLIO) : undefined,
  );
  const conversations = generateConversations(random, persona?.conversations);
  return { random, data: { banking, portfolio, conversations } };
}

function emptyBanking(today: string): SeedBanking {
  return {
    banks: [],
    transactions: [],
    balances: {},
    bills: {},
    recentFrom: today,
    consentDays: DEFAULT_BANKING_PROFILE.consentDays,
  };
}
