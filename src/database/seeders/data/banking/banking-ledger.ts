import { addDaysToDayKey, addMonthsToDayKey } from "@/shared/dates";
import type { BankingProfile } from "../profiles";
import type { Random } from "../random";
import type { SeedTransaction } from "./banking.types";

/** [hora, minuto] em São Paulo. */
type Clock = [number, number];

export type NewTransaction = Pick<
  SeedTransaction,
  "account" | "occurredOn" | "amountCents" | "description" | "providerCategory"
> &
  Partial<SeedTransaction> & {
    /** Horário fixo; sem ele nem `hours`, o lançamento fica só com o dia. */
    time?: Clock;
    /** Faixa de horas para sortear o horário. */
    hours?: [number, number];
  };

type EntryDefaults = Pick<SeedTransaction, "direction" | "kind">;

export interface OwnTransfer {
  from: string;
  to: string;
  occurredOn: string;
  amountCents: number;
  /** Como cada conta descreve a transferência. */
  sentDescription: string;
  receivedDescription: string;
  time: Clock;
}

const pad = (value: number) => String(value).padStart(2, "0");
const atSaoPaulo = (day: string, [hour, minute]: Clock) =>
  new Date(`${day}T${pad(hour)}:${pad(minute)}:00-03:00`);
const lastDayOf = (month: string) =>
  Number(addDaysToDayKey(addMonthsToDayKey(`${month}-01`, 1), -1).slice(8));

/** O dia do mês (YYYY-MM), ou o último dia quando ele não existe. */
export const dayIn = (month: string, day: number): string =>
  `${month}-${pad(Math.min(day, lastDayOf(month)))}`;

/** O nome do lugar, como o provedor devolve: sem o prefixo do intermediador, com iniciais. */
export function merchantNameFrom(description: string): string {
  return description
    .replace(/^(IFOOD|MERCADO LIVRE|SHOPEE|MAGAZINE LUIZA|KABUM|FAST SHOP|TOK STOK) ?\*/, "")
    .replace(/\s*\*.*$/, "")
    .trim()
    .toLowerCase()
    .replace(/(^|\s)\S/g, (initial) => initial.toUpperCase());
}

/** Divide um total em parcelas inteiras que somam exatamente o total. */
export function splitCents(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  return Array.from({ length: parts }, (_, i) => (i < total - base * parts ? base + 1 : base));
}

/** Saídas menos entradas: o que os lançamentos tiram da conta (ou somam na fatura). */
export const outflowCents = (entries: readonly SeedTransaction[]): number =>
  entries.reduce(
    (sum, entry) => sum + (entry.direction === "debit" ? entry.amountCents : -entry.amountCents),
    0,
  );

/**
 * Onde os lançamentos sorteados se acumulam. Nada depois de hoje nem sem valor entra, mas o
 * sorteio do horário acontece do mesmo jeito: a semente dá sempre o mesmo conjunto.
 */
export class BankingLedger {
  readonly entries: SeedTransaction[] = [];

  constructor(
    private readonly today: string,
    private readonly random: Random,
    private readonly profile: BankingProfile,
  ) {}

  income(entry: NewTransaction): void {
    this.add(entry, { direction: "credit", kind: "income" });
  }

  /** Uma conta paga ou compra; sem `merchantName`, o lançamento fica sem estabelecimento. */
  payment(entry: NewTransaction): void {
    this.add(entry, { direction: "debit", kind: "purchase" });
  }

  /** Uma compra com o nome do lugar tirado da descrição e horário sorteado. */
  purchase(entry: NewTransaction & { hours: [number, number] }): void {
    this.payment({ merchantName: merchantNameFrom(entry.description), ...entry });
  }

  /** Transferência entre contas da própria pessoa: sai de uma e entra na outra. */
  transfer({ from, to, sentDescription, receivedDescription, ...entry }: OwnTransfer): void {
    const common = { ...entry, providerCategory: "transferencias" };
    this.add(
      { ...common, account: from, description: sentDescription },
      { direction: "debit", kind: "transfer_own" },
    );
    this.add(
      { ...common, account: to, description: receivedDescription },
      { direction: "credit", kind: "transfer_own" },
    );
  }

  add({ time, hours, ...entry }: NewTransaction, defaults: EntryDefaults): void {
    const clock = hours ? this.clockWithin(hours) : time;
    if (entry.occurredOn > this.today || entry.amountCents <= 0) return;
    this.entries.push({
      providerTransactionId: `seed-${String(this.entries.length + 1).padStart(5, "0")}`,
      occurredAt: clock ? atSaoPaulo(entry.occurredOn, clock) : null,
      merchantName: null,
      status: "posted",
      installmentNumber: null,
      installmentTotal: null,
      purchaseTotalCents: null,
      purchasedOn: null,
      ...defaults,
      ...entry,
    });
  }

  /** O cartão de uma compra: quase sempre o do banco principal. */
  card(): string {
    return this.profile.banks === 1 || this.random.chance(0.7) ? "a-card" : "b-card";
  }

  /** Quantidade de compras do dia a dia, no ritmo da pessoa. */
  countBetween(min: number, max: number): number {
    return Math.max(0, Math.round(this.random.int(min, max) * this.profile.intensity));
  }

  /** Valor de uma compra do dia a dia (em reais, de `min` a `max`), no padrão da pessoa. */
  amountBetween(min: number, max: number): number {
    return Math.round(this.random.reais(min, max) * this.profile.spend);
  }

  isLikely(probability: number): boolean {
    return this.random.chance(Math.min(probability * this.profile.intensity, 0.97));
  }

  private clockWithin([from, to]: [number, number]): Clock {
    return [this.random.int(from, to), this.random.int(0, 59)];
  }
}
