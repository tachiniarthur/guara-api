/**
 * Sorteios dos seeders (como o Faker das factories do Laravel), com semente: a mesma semente
 * dá sempre o mesmo conjunto (`pnpm db:seed --seed=42`); sem ela, cada execução é diferente.
 */
export interface Random {
  readonly seed: number;
  /** [0, 1) */
  next(): number;
  /** Inteiro de `min` a `max`, inclusive. */
  int(min: number, max: number): number;
  /** Valor em centavos entre `min` e `max` reais (com centavos). */
  reais(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** `count` itens diferentes, em ordem aleatória. */
  sample<T>(items: readonly T[], count: number): T[];
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2_147_483_647);
}

/** mulberry32: pequeno, rápido e determinístico. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const int = (min: number, max: number) => Math.floor(min + next() * (max - min + 1));
  return {
    seed,
    next,
    int,
    reais: (min, max) => int(Math.round(min * 100), Math.round(max * 100)),
    chance: (probability) => next() < probability,
    pick: (items) => items[int(0, items.length - 1)]!,
    sample: (items, count) => {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = int(0, i);
        [copy[i], copy[j]] = [copy[j]!, copy[i]!];
      }
      return copy.slice(0, Math.min(count, copy.length));
    },
  };
}
