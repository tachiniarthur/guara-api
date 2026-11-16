import type { INestApplicationContext } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { DATABASE_SEEDERS } from "./database.seeder";
import { clearSeededData, hasSeededData } from "./fresh";
import { randomSeed } from "./data/random";
import type { Persona } from "./data/personas";
import { generateSeedData, type Seeder } from "./seeder";

export interface RunSeedersOptions {
  userId: string;
  /** Só estes (o `--class`); padrão: todos, na ordem do `DatabaseSeeder`. */
  seeders?: readonly Seeder[];
  /** Apaga antes o que os seeders gravaram para o usuário. */
  fresh?: boolean;
  /** Semente do sorteio: a mesma dá o mesmo conjunto. Padrão: uma nova a cada execução. */
  seed?: number;
  now?: Date;
  /** Semeia uma persona: os perfis dela moldam os dados e o `PersonaSeeder` cuida da conta. */
  persona?: Persona;
  withCpf?: boolean;
  log?: (message: string) => void;
}

/**
 * Roda os seeders para um usuário. Sem `fresh`, recusa gravar tudo de novo para quem já tem os
 * dados (duplicaria a carteira); um seeder só (`--class`) roda sempre.
 */
export async function runSeeders(
  app: INestApplicationContext,
  {
    userId,
    seeders,
    fresh = false,
    seed = randomSeed(),
    now = new Date(),
    persona,
    withCpf = false,
    log = () => {},
  }: RunSeedersOptions,
): Promise<{ seed: number }> {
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
  const { random, data } = generateSeedData(today, seed, persona);
  log(`semente ${seed} (repita com --seed=${seed})`);
  const ctx = { app, db, userId, now, today, random, data, persona, withCpf };
  for (const seeder of seeders ?? DATABASE_SEEDERS) {
    await seeder.run({ ...ctx, log: (message) => log(`${seeder.name}: ${message}`) });
  }
  return { seed };
}
