import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { parseDecimalToCents } from "@/shared/money";
import { type FetchFn, HTTP_FETCH, UpstreamError, getJson } from "../http";

/**
 * Tabela FIPE: preço de referência de veículos (módulo de bens), pela API v2 da Parallelum
 * (https://fipe.parallelum.com.br/api/v2, documentação em https://deividfortuna.github.io/fipe/v2/).
 * Sem token: 500 requisições por dia; com o token gratuito (`X-Subscription-Token`): 1.000.
 */

export const FIPE_VEHICLE_TYPES = ["cars", "motorcycles", "trucks"] as const;
export type FipeVehicleType = (typeof FIPE_VEHICLE_TYPES)[number];

export interface FipeOption {
  code: string;
  name: string;
}

export interface FipePrice {
  fipeCode: string;
  priceCents: number;
  /** Mês de referência da tabela, "YYYY-MM". */
  referenceMonth: string;
  brand: string;
  model: string;
  /** Ano-modelo; a FIPE usa 32000 para veículo zero quilômetro. */
  modelYear: number;
  fuel: string;
}

export abstract class FipeClient {
  abstract listBrands(type: FipeVehicleType): Promise<FipeOption[]>;
  abstract listModels(type: FipeVehicleType, brandCode: string): Promise<FipeOption[]>;
  abstract listYears(
    type: FipeVehicleType,
    brandCode: string,
    modelCode: string,
  ): Promise<FipeOption[]>;
  abstract getPrice(
    type: FipeVehicleType,
    brandCode: string,
    modelCode: string,
    yearCode: string,
  ): Promise<FipePrice>;
  /** Preço pelo código FIPE ("005340-6") e o código do ano ("2014-3"). */
  abstract getPriceByCode(
    type: FipeVehicleType,
    fipeCode: string,
    yearCode: string,
  ): Promise<FipePrice>;
}

const SERVICE = "fipe";

const MONTHS: Record<string, string> = {
  janeiro: "01",
  fevereiro: "02",
  marco: "03",
  abril: "04",
  maio: "05",
  junho: "06",
  julho: "07",
  agosto: "08",
  setembro: "09",
  outubro: "10",
  novembro: "11",
  dezembro: "12",
};

/** "outubro de 2026" → "2026-10". `null` se o texto não estiver nesse formato. */
export function parseFipeReferenceMonth(text: string): string | null {
  const normalized = text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
  const match = /^([a-z]+)\s+de\s+(\d{4})$/.exec(normalized);
  const month = match ? MONTHS[match[1]!] : undefined;
  return match && month ? `${match[2]}-${month}` : null;
}

/** "R$ 10.000,00" → 1000000 (centavos). `null` se não for um valor em reais. */
export function parseFipePriceCents(text: string): number | null {
  const value = text.replace(/^\s*R\$\s*/, "");
  try {
    const cents = parseDecimalToCents(value);
    return cents >= 0 ? cents : null;
  } catch {
    return null;
  }
}

interface VehicleDetail {
  brand?: string;
  codeFipe?: string;
  fuel?: string;
  model?: string;
  modelYear?: number;
  price?: string;
  referenceMonth?: string;
}

function toOptions(body: unknown): FipeOption[] {
  if (!Array.isArray(body)) return [];
  return body.flatMap((item: { code?: unknown; name?: unknown } | null) =>
    typeof item?.code === "string" && typeof item.name === "string"
      ? [{ code: item.code, name: item.name.trim() }]
      : [],
  );
}

function toPrice(body: VehicleDetail): FipePrice {
  const priceCents = parseFipePriceCents(body.price ?? "");
  const referenceMonth = parseFipeReferenceMonth(body.referenceMonth ?? "");
  if (
    priceCents === null ||
    referenceMonth === null ||
    !body.codeFipe ||
    typeof body.modelYear !== "number"
  ) {
    throw new UpstreamError(SERVICE, "unavailable", 200, "resposta fora do formato esperado");
  }
  return {
    fipeCode: body.codeFipe,
    priceCents,
    referenceMonth,
    brand: body.brand?.trim() ?? "",
    model: body.model?.trim() ?? "",
    modelYear: body.modelYear,
    fuel: body.fuel?.trim() ?? "",
  };
}

@Injectable()
export class HttpFipeClient extends FipeClient {
  private readonly baseUrl: string;
  private readonly token: string | undefined;

  constructor(
    config: AppConfig,
    @Inject(HTTP_FETCH) private readonly fetchFn: FetchFn,
  ) {
    super();
    this.baseUrl = config.get("FIPE_BASE_URL").replace(/\/$/, "");
    this.token = config.get("FIPE_TOKEN");
  }

  /** GET num caminho relativo; cada segmento é codificado (códigos vêm do usuário). */
  private get<T>(...segments: string[]): Promise<T> {
    const url = `${this.baseUrl}/${segments.map(encodeURIComponent).join("/")}`;
    const headers: Record<string, string> = this.token
      ? { "X-Subscription-Token": this.token }
      : {};
    return getJson<T>(this.fetchFn, SERVICE, url, { headers });
  }

  async listBrands(type: FipeVehicleType): Promise<FipeOption[]> {
    return toOptions(await this.get(type, "brands"));
  }

  async listModels(type: FipeVehicleType, brandCode: string): Promise<FipeOption[]> {
    return toOptions(await this.get(type, "brands", brandCode, "models"));
  }

  async listYears(
    type: FipeVehicleType,
    brandCode: string,
    modelCode: string,
  ): Promise<FipeOption[]> {
    return toOptions(await this.get(type, "brands", brandCode, "models", modelCode, "years"));
  }

  async getPrice(
    type: FipeVehicleType,
    brandCode: string,
    modelCode: string,
    yearCode: string,
  ): Promise<FipePrice> {
    return toPrice(
      await this.get<VehicleDetail>(
        type,
        "brands",
        brandCode,
        "models",
        modelCode,
        "years",
        yearCode,
      ),
    );
  }

  async getPriceByCode(
    type: FipeVehicleType,
    fipeCode: string,
    yearCode: string,
  ): Promise<FipePrice> {
    return toPrice(await this.get<VehicleDetail>(type, fipeCode, "years", yearCode));
  }
}
