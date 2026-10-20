/**
 * Evolução do patrimônio investido a partir das fotos diárias (`portfolio_snapshots`), com
 * rentabilidade por cotas (time-weighted): aportes e resgates entre duas fotos não contam como
 * ganho. Comparada ao CDI acumulado nas mesmas datas.
 *
 * Limitação conhecida: a foto só soma posições com valor conhecido; movimentação de posição
 * sem valor distorce o retorno daquele dia.
 *
 * TS puro, sem Nest.
 */
import { type Decimal, dec, toPercentString } from "../finance/decimal";
import type { DailyRatePoint } from "../finance/performance";

export interface ValuePoint {
  /** "YYYY-MM-DD". */
  date: string;
  valueCents: number;
}

/** Fluxo de caixa da carteira: aporte positivo, resgate negativo. */
export interface CashFlow {
  date: string;
  amountCents: number;
}

export interface EvolutionPoint {
  date: string;
  valueCents: number;
  /** Rentabilidade acumulada desde o primeiro ponto, porcentagem com 2 casas. */
  returnPct: string;
  /** CDI acumulado desde o primeiro ponto; `null` sem a série. */
  cdiPct: string | null;
}

/** `points` em ordem cronológica, um por dia. */
export function portfolioEvolution(
  points: ValuePoint[],
  flows: CashFlow[],
  cdi: DailyRatePoint[] | null,
): EvolutionPoint[] {
  if (points.length === 0) return [];
  let growth: Decimal = dec(1);
  let cdiGrowth: Decimal = dec(1);
  const result: EvolutionPoint[] = [
    {
      date: points[0]!.date,
      valueCents: points[0]!.valueCents,
      returnPct: "0.00",
      cdiPct: cdi && "0.00",
    },
  ];
  for (let i = 1; i < points.length; i += 1) {
    const previous = points[i - 1]!;
    const current = points[i]!;
    const flow = flows
      .filter((f) => f.date > previous.date && f.date <= current.date)
      .reduce((sum, f) => sum + f.amountCents, 0);
    // Sem base (carteira zerada no ponto anterior), o dia não tem rentabilidade.
    if (previous.valueCents > 0) {
      growth = growth.times(dec(current.valueCents - flow).dividedBy(previous.valueCents));
    }
    if (cdi) {
      for (const rate of cdi) {
        if (rate.date > previous.date && rate.date <= current.date) {
          cdiGrowth = cdiGrowth.times(dec(rate.value).dividedBy(100).plus(1));
        }
      }
    }
    result.push({
      date: current.date,
      valueCents: current.valueCents,
      returnPct: toPercentString(growth.minus(1)),
      cdiPct: cdi && toPercentString(cdiGrowth.minus(1)),
    });
  }
  return result;
}
