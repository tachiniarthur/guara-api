import type { INestApplicationContext } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { DATABASE_SEEDERS } from "./database.seeder";
import { clearSeededData, hasSeededData } from "./fresh";
import { portfolioFor, type Seeder } from "./seeder";

export interface RunSeedersOptions {
  userId: string;
  /** Só estes (o `--class`); padrão: todos, na ordem do `DatabaseSeeder`. */
  seeders?: readonly Seeder[];
  /** Apaga antes o que os seeders gravaram para o usuário. */
  fresh?: boolean;
  now?: Date;
  log?: (message: string) => void;
}

/**
 * Roda os seeders para um usuário. Sem `fresh`, recusa gravar tudo de novo para quem já tem os
 * dados (duplicaria a carteira); um seeder só (`--class`) roda sempre.
 */
export async function runSeeders(
  app: INestApplicationContext,
  { userId, seeders, fresh = false, now = new Date(), log = () => {} }: RunSeedersOptions,
): Promise<void> {
  const db = app.get(ServiceDatabase).db;
  const all = seeders === undefined;
  if (fresh) {
    await clearSeededData(db, userId);
    log("dados anteriores dos seeders apagados (--fresh)");
  } else if (all && (await hasSeededData(db, userId))) {
    throw new Error(
      "o usuário já tem os dados dos seeders; use --fresh para apagar e gravar de novo",
    );
  }
  const today = dayKeyInSaoPaulo(now);
  const ctx = { app, db, userId, now, today, portfolio: portfolioFor(today) };
  for (const seeder of seeders ?? DATABASE_SEEDERS) {
    await seeder.run({ ...ctx, log: (message) => log(`${seeder.name}: ${message}`) });
  }
}
