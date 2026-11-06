import type { INestApplicationContext } from "@nestjs/common";
import type { Db } from "@/infra/database";
import { generateDemoPortfolio, type DemoPortfolioData } from "./data/portfolio";

/**
 * Seeders no estilo do Laravel: cada um preenche uma parte do banco para um usuário e o
 * `DatabaseSeeder` chama todos na ordem. Rodam pelo `pnpm db:seed` (ver `src/scripts/seed.ts`),
 * nunca pela API. Os dados são fictícios e determinísticos (a mesma data dá o mesmo conjunto).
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
  /** Dados da carteira de exemplo para `today`. */
  portfolio: DemoPortfolioData;
  log: (message: string) => void;
}

export interface Seeder {
  /** Nome usado no `--class` (ex.: `BankingSeeder`). */
  readonly name: string;
  run(ctx: SeedContext): Promise<void>;
}

export function portfolioFor(today: string): DemoPortfolioData {
  return generateDemoPortfolio(today);
}
