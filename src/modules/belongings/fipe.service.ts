import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import {
  type FipeOption,
  type FipePrice,
  FipeClient,
  type FipeVehicleType,
  isUpstreamError,
} from "@/integrations";
import type {
  FipeOptionListResponse,
  FipePriceQuery,
  FipePriceResponse,
  FipeYearsQuery,
} from "@/shared/schemas";
import { FipeCache } from "./fipe-cache";

/** Marcas, modelos e anos mudam pouco. PROVISÓRIO. */
export const FIPE_CATALOG_TTL_SECONDS = 30 * 24 * 60 * 60;
/** A tabela muda uma vez por mês; um dia de cache segura o limite diário da Parallelum. PROVISÓRIO. */
export const FIPE_PRICE_TTL_SECONDS = 24 * 60 * 60;

/** `null` quando a FIPE responde 404 (código inexistente): fica no cache como "não existe". */
async function orNull<T>(fetch: () => Promise<T>): Promise<T | null> {
  try {
    return await fetch();
  } catch (error) {
    if (isUpstreamError(error, "not_found")) return null;
    throw error;
  }
}

function unavailable(): AppException {
  return AppException.upstreamUnavailable(
    "A tabela FIPE não respondeu agora. Tente de novo em instantes.",
  );
}

/**
 * Consulta à tabela FIPE com cache (Redis). Usado pela busca do veículo no app, pelo cadastro e
 * pela atualização mensal do valor. Falha da FIPE sem cópia guardada vira `UPSTREAM_UNAVAILABLE`.
 */
@Injectable()
export class FipeService {
  constructor(
    private readonly client: FipeClient,
    private readonly cache: FipeCache,
  ) {}

  brands(type: FipeVehicleType): Promise<FipeOptionListResponse> {
    return this.options(`brands:${type}`, () => this.client.listBrands(type));
  }

  models(type: FipeVehicleType, brand: string): Promise<FipeOptionListResponse> {
    return this.options(`models:${type}:${brand}`, () => this.client.listModels(type, brand));
  }

  years(query: FipeYearsQuery): Promise<FipeOptionListResponse> {
    return this.options(`years:${query.type}:${query.brand}:${query.model}`, () =>
      this.client.listYears(query.type, query.brand, query.model),
    );
  }

  async price(query: FipePriceQuery): Promise<FipePriceResponse> {
    const key = `price:${query.type}:${query.brand}:${query.model}:${query.year}`;
    const result = await this.cached(key, FIPE_PRICE_TTL_SECONDS, () =>
      this.client.getPrice(query.type, query.brand, query.model, query.year),
    );
    return this.toPriceResponse(query.type, query.year, result);
  }

  /** Preço pelo código FIPE e ano; o cadastro do veículo e o job mensal usam este. */
  async priceByCode(
    type: FipeVehicleType,
    fipeCode: string,
    yearCode: string,
  ): Promise<FipePriceResponse> {
    const result = await this.cached(
      `price-code:${type}:${fipeCode}:${yearCode}`,
      FIPE_PRICE_TTL_SECONDS,
      () => this.client.getPriceByCode(type, fipeCode, yearCode),
    );
    return this.toPriceResponse(type, yearCode, result);
  }

  private async options(
    key: string,
    fetch: () => Promise<FipeOption[]>,
  ): Promise<FipeOptionListResponse> {
    const { value, stale } = await this.cached(key, FIPE_CATALOG_TTL_SECONDS, fetch);
    if (value === null) throw AppException.notFound("Não encontramos esse veículo na tabela FIPE.");
    return { data: value, stale };
  }

  private async cached<T>(
    key: string,
    ttlSeconds: number,
    fetch: () => Promise<T>,
  ): Promise<{ value: T | null; stale: boolean }> {
    try {
      return await this.cache.remember(key, ttlSeconds, () => orNull(fetch));
    } catch (error) {
      if (isUpstreamError(error)) throw unavailable();
      throw error;
    }
  }

  private toPriceResponse(
    type: FipeVehicleType,
    yearCode: string,
    result: { value: FipePrice | null; stale: boolean },
  ): FipePriceResponse {
    if (!result.value) {
      throw AppException.notFound("Não encontramos esse veículo e ano na tabela FIPE.");
    }
    return { vehicleType: type, yearCode, ...result.value, stale: result.stale };
  }
}
