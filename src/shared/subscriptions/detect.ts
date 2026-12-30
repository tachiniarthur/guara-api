import { addMonthsToDayKey, monthOfDay, monthsBetween } from "../dates";

/**
 * Detecção de assinaturas (E07), TS puro. Regras PROVISÓRIAS:
 *
 * - Mesmo estabelecimento (`merchant_key`), compras em débito.
 * - Mensal: a sequência mais recente de cobranças com 25 a 35 dias entre uma e outra, pelo menos
 *   3. Anual: 350 a 380 dias, pelo menos 2.
 * - Valor parecido: cada cobrança até 10% da anterior. Um único degrau maior é aceito como
 *   mudança de preço (a sequência continua a mesma); dois degraus não é assinatura.
 * - Aumento de preço: o valor depois do degrau mais de 10% acima do de antes.
 * - Parada: sem cobrança em 2 períodos.
 */

export type BillingPeriod = "monthly" | "yearly";

export interface ChargeForDetection {
  /** Dia em São Paulo. */
  occurredOn: string;
  amountCents: number;
}

export interface DetectedSubscription {
  period: BillingPeriod;
  charges: number;
  firstChargeOn: string;
  lastChargeOn: string;
  lastAmountCents: number;
  /** Média das cobranças com o preço atual. */
  averageAmountCents: number;
  nextChargeOn: string;
  /** `true` sem cobrança em 2 períodos. */
  stopped: boolean;
  /** Aumento acima de 10%: valor anterior e a primeira cobrança com o novo. */
  priceIncrease: { previousAmountCents: number; changedOn: string } | null;
}

const PERIODS: Record<
  BillingPeriod,
  { minDays: number; maxDays: number; minCharges: number; months: number }
> = {
  monthly: { minDays: 25, maxDays: 35, minCharges: 3, months: 1 },
  yearly: { minDays: 350, maxDays: 380, minCharges: 2, months: 12 },
};
/** Diferença aceita entre duas cobranças da mesma assinatura (fora do degrau de preço). */
const SIMILAR_AMOUNT = 0.1;

/** Dias sem cobrança (2 períodos) para a assinatura aparecer como parada. */
export function stoppedAfterDays(period: BillingPeriod): number {
  return PERIODS[period].maxDays * 2;
}

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const similar = (a: number, b: number) => Math.abs(b - a) <= a * SIMILAR_AMOUNT;

/** Sequência mais recente com o intervalo do período (do mais antigo ao mais novo). */
function trailingChain(charges: ChargeForDetection[], period: BillingPeriod) {
  const { minDays, maxDays } = PERIODS[period];
  const chain = [charges[charges.length - 1]!];
  for (let index = charges.length - 2; index >= 0; index -= 1) {
    const gap = daysBetween(charges[index]!.occurredOn, chain[0]!.occurredOn);
    if (gap < minDays || gap > maxDays) break;
    chain.unshift(charges[index]!);
  }
  return chain;
}

/** Degraus de preço da sequência (posições onde o valor muda mais de 10%). */
function priceSteps(chain: ChargeForDetection[]): number[] {
  const steps: number[] = [];
  for (let index = 1; index < chain.length; index += 1) {
    if (!similar(chain[index - 1]!.amountCents, chain[index]!.amountCents)) steps.push(index);
  }
  return steps;
}

/**
 * Assinatura nas cobranças de um estabelecimento, ou `null`. Tenta mensal e depois anual.
 * Cobranças no mesmo dia viram uma só (a de maior valor).
 */
export function detectSubscription(
  input: readonly ChargeForDetection[],
  today: string,
): DetectedSubscription | null {
  const byDay = new Map<string, number>();
  for (const charge of input) {
    byDay.set(charge.occurredOn, Math.max(byDay.get(charge.occurredOn) ?? 0, charge.amountCents));
  }
  const charges = [...byDay.entries()]
    .map(([occurredOn, amountCents]) => ({ occurredOn, amountCents }))
    .sort((a, b) => (a.occurredOn < b.occurredOn ? -1 : 1));
  if (charges.length < 2) return null;

  for (const period of ["monthly", "yearly"] as const) {
    const rules = PERIODS[period];
    const chain = trailingChain(charges, period);
    if (chain.length < rules.minCharges) continue;
    const steps = priceSteps(chain);
    if (steps.length > 1) continue;
    const current = steps.length === 1 ? chain.slice(steps[0]) : chain;
    const before = steps.length === 1 ? chain.slice(0, steps[0]) : [];
    const last = chain[chain.length - 1]!;
    const average = Math.round(
      current.reduce((total, charge) => total + charge.amountCents, 0) / current.length,
    );
    const previous = before.at(-1)?.amountCents ?? null;
    const increase =
      previous !== null && current[0]!.amountCents > previous * (1 + SIMILAR_AMOUNT)
        ? { previousAmountCents: previous, changedOn: current[0]!.occurredOn }
        : null;
    return {
      period,
      charges: chain.length,
      firstChargeOn: chain[0]!.occurredOn,
      lastChargeOn: last.occurredOn,
      lastAmountCents: last.amountCents,
      averageAmountCents: average,
      nextChargeOn: addMonthsToDayKey(last.occurredOn, rules.months),
      stopped: daysBetween(last.occurredOn, today) > stoppedAfterDays(period),
      priceIncrease: increase,
    };
  }
  return null;
}

/**
 * Próxima cobrança a partir de hoje: uma data que já passou avança de período em período,
 * mantendo o dia (31 vira o último dia dos meses mais curtos).
 */
export function upcomingChargeOn(chargeOn: string, period: BillingPeriod, today: string): string {
  const { months } = PERIODS[period];
  if (chargeOn >= today) return chargeOn;
  // Salto direto para o mês de hoje: a data vem da pessoa e pode ser de séculos atrás.
  const elapsed = Math.floor(monthsBetween(monthOfDay(chargeOn), monthOfDay(today)) / months);
  const upcoming = addMonthsToDayKey(chargeOn, months * elapsed);
  return upcoming >= today ? upcoming : addMonthsToDayKey(chargeOn, months * (elapsed + 1));
}

/** Valor por mês: anual dividida por 12 (arredondada). */
export function monthlyAmountCents(period: BillingPeriod, amountCents: number): number {
  return period === "yearly" ? Math.round(amountCents / 12) : amountCents;
}

/**
 * Serviços conhecidos (PROVISÓRIO): nome para mostrar a partir do estabelecimento normalizado.
 * A chave casa como palavra inteira no `merchant_key`.
 */
const KNOWN_SERVICES: ReadonlyArray<{ phrase: string; name: string }> = [
  { phrase: "netflix", name: "Netflix" },
  { phrase: "spotify", name: "Spotify" },
  { phrase: "disney", name: "Disney+" },
  { phrase: "hbo", name: "Max" },
  { phrase: "prime video", name: "Prime Video" },
  { phrase: "amazon prime", name: "Amazon Prime" },
  { phrase: "youtube", name: "YouTube Premium" },
  { phrase: "deezer", name: "Deezer" },
  { phrase: "globoplay", name: "Globoplay" },
  { phrase: "apple", name: "Apple" },
  { phrase: "google", name: "Google One" },
  { phrase: "smart fit", name: "Smart Fit" },
  { phrase: "vivo", name: "Vivo" },
  { phrase: "claro", name: "Claro" },
];

export function knownServiceName(merchantKey: string): string | null {
  const text = ` ${merchantKey} `;
  return KNOWN_SERVICES.find((service) => text.includes(` ${service.phrase} `))?.name ?? null;
}
