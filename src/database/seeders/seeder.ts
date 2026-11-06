import type { INestApplicationContext } from "@nestjs/common";
import type { Db } from "@/infra/database";
import { generateBanking, type SeedBanking } from "./data/banking";
import { generateConversations, type DemoConversation } from "./data/chat";
import { generateDemoPortfolio, type DemoPortfolioData } from "./data/portfolio";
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

/** Sorteia tudo de uma vez, na mesma ordem: a mesma semente dá sempre o mesmo conjunto. */
export function generateSeedData(today: string, seed: number): { random: Random; data: SeedData } {
  const random = createRandom(seed);
  const banking = generateBanking(today, random);
  const portfolio = generateDemoPortfolio(today, random);
  const conversations = generateConversations(random);
  return { random, data: { banking, portfolio, conversations } };
}
