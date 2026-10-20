import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { type FetchFn, HTTP_FETCH, getJson, isUpstreamError } from "../http";

/**
 * SGS do Banco Central (https://api.bcb.gov.br/dados/serie/bcdata.sgs.{código}/dados), pública e
 * sem chave. Desde 2025-03-26 a consulta exige `dataInicial` e `dataFinal` (dd/MM/aaaa) e aceita
 * no máximo 10 anos por chamada; o client divide intervalos maiores.
 */

/** Séries usadas (códigos do SGS). */
export const SGS_SERIES = {
  /** CDI diário, % ao dia (ex.: "0.050788"). */
  CDI_DAILY: 12,
  /** CDI anualizado base 252, % ao ano. */
  CDI_ANNUALIZED: 4389,
  /** Meta da Selic definida pelo Copom, % ao ano. */
  SELIC_TARGET: 432,
  /** IPCA mensal, % no mês. */
  IPCA_MONTHLY: 433,
  /** IPCA acumulado em 12 meses, %. */
  IPCA_12_MONTHS: 13522,
} as const;

export interface SgsPoint {
  /** "YYYY-MM-DD". */
  date: string;
  /** Valor como o BCB publica, string decimal. */
  value: string;
}

export abstract class BcbSgsClient {
  /** Pontos da série entre as datas (inclusive), "YYYY-MM-DD", em ordem cronológica. */
  abstract getSeries(code: number, from: string, to: string): Promise<SgsPoint[]>;
}

const SERVICE = "bcb-sgs";
const MAX_YEARS_PER_QUERY = 10;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const BR_DAY = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const DECIMAL = /^-?\d+(\.\d+)?$/;

const toBr = (day: string) => {
  const [, year, month, date] = DAY.exec(day)!;
  return `${date}/${month}/${year}`;
};

/** Divide [from, to] em janelas de até 10 anos (a última termina em `to`). */
export function splitSgsRange(from: string, to: string): Array<[string, string]> {
  if (!DAY.test(from) || !DAY.test(to)) throw new RangeError("datas em YYYY-MM-DD");
  const windows: Array<[string, string]> = [];
  let start = from;
  while (start <= to) {
    const [, year, rest] = /^(\d{4})(-\d{2}-\d{2})$/.exec(start)!;
    const limit = new Date(`${Number(year) + MAX_YEARS_PER_QUERY}${rest}T00:00:00Z`);
    limit.setUTCDate(limit.getUTCDate() - 1);
    const end = limit.toISOString().slice(0, 10) < to ? limit.toISOString().slice(0, 10) : to;
    windows.push([start, end]);
    const next = new Date(`${end}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    start = next.toISOString().slice(0, 10);
  }
  return windows;
}

@Injectable()
export class HttpBcbSgsClient extends BcbSgsClient {
  private readonly baseUrl: string;

  constructor(
    config: AppConfig,
    @Inject(HTTP_FETCH) private readonly fetchFn: FetchFn,
  ) {
    super();
    this.baseUrl = config.get("BCB_SGS_BASE_URL").replace(/\/$/, "");
  }

  async getSeries(code: number, from: string, to: string): Promise<SgsPoint[]> {
    const points: SgsPoint[] = [];
    for (const [start, end] of splitSgsRange(from, to)) {
      const url = new URL(`${this.baseUrl}/bcdata.sgs.${code}/dados`);
      url.searchParams.set("formato", "json");
      url.searchParams.set("dataInicial", toBr(start));
      url.searchParams.set("dataFinal", toBr(end));
      let body: Array<{ data?: string; valor?: string }>;
      try {
        body = await getJson(this.fetchFn, SERVICE, url.toString());
      } catch (error) {
        // 404: a série não tem valor no intervalo (ex.: só fim de semana).
        if (isUpstreamError(error, "not_found")) continue;
        throw error;
      }
      for (const item of Array.isArray(body) ? body : []) {
        const day = BR_DAY.exec(item.data ?? "");
        const value = item.valor?.trim() ?? "";
        if (!day || !DECIMAL.test(value)) continue;
        points.push({ date: `${day[3]}-${day[2]}-${day[1]}`, value });
      }
    }
    return points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }
}
