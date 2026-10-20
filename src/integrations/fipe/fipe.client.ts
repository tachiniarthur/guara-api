import { Injectable } from "@nestjs/common";
import { NotImplementedError } from "../not-implemented.error";

/** Tabela FIPE: preço de referência de veículos (módulo de bens). */

export type FipeVehicleType = "cars" | "motorcycles" | "trucks";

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
}

@Injectable()
export class NotImplementedFipeClient implements FipeClient {
  listBrands(): Promise<FipeOption[]> {
    throw new NotImplementedError("fipe", "listBrands");
  }
  listModels(): Promise<FipeOption[]> {
    throw new NotImplementedError("fipe", "listModels");
  }
  listYears(): Promise<FipeOption[]> {
    throw new NotImplementedError("fipe", "listYears");
  }
  getPrice(): Promise<FipePrice> {
    throw new NotImplementedError("fipe", "getPrice");
  }
}
