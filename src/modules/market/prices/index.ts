import {
  ApiPricesReader,
  FxSource,
  PricesReader,
  UsPriceProvider,
  WorkerPricesReader,
} from "./access";
import { BrapiPriceProvider } from "./brapi.provider";
import { CreditBudgetService } from "./credit-budget.service";
import { FetchPricesJob } from "./fetch-prices.job";
import { ForeignAssetsService } from "./foreign-assets.service";
import { ForeignListingsRegistry } from "./foreign-listings.registry";
import { ForeignSearchMemory } from "./foreign-search.memory";
import { FxRatesService } from "./fx-rates.service";
import { PriceFetchRequester } from "./price-fetch.requester";
import { PriceRouter } from "./price-router";
import { PricesRepository } from "./prices.repository";
import { PricesService } from "./prices.service";
import { QueuedFxSource } from "./queued-fx.source";
import { QueuedUsPriceProvider } from "./queued-us.provider";
import { RefreshForeignQuotesJob } from "./refresh-foreign-quotes.job";
import { TwelveDataPriceProvider } from "./twelve-data.provider";
import { UsQuotesLicense } from "./us-quotes-license";

export * from "./access";
export * from "./convert";
export * from "./credit-budget.service";
export * from "./fetch-prices.job";
export * from "./foreign-assets.service";
export * from "./foreign-listings.registry";
export * from "./fx-rates";
export * from "./fx-rates.service";
export * from "./price-fetch.requester";
export * from "./price-provider";
export * from "./price-router";
export * from "./prices.repository";
export * from "./prices.service";
export * from "./refresh-foreign-quotes.job";
export * from "./us-quotes-license";
export { BrapiPriceProvider, QueuedFxSource, QueuedUsPriceProvider, TwelveDataPriceProvider };

const SHARED = [
  PricesRepository,
  UsQuotesLicense,
  BrapiPriceProvider,
  PriceRouter,
  PricesService,
  ForeignSearchMemory,
];

/**
 * Preços no processo HTTP: só lê as tabelas globais (papel `guara_api`) e pede ao worker o que
 * faltar (`fetch-prices`).
 */
export const API_PRICES_PROVIDERS = [
  ...SHARED,
  { provide: PricesReader, useClass: ApiPricesReader },
  PriceFetchRequester,
  ForeignAssetsService,
  { provide: FxSource, useClass: QueuedFxSource },
  { provide: UsPriceProvider, useClass: QueuedUsPriceProvider },
];

/** Preços no worker: busca nas fontes, grava e controla os créditos. */
export const WORKER_PRICES_PROVIDERS = [
  ...SHARED,
  { provide: PricesReader, useClass: WorkerPricesReader },
  CreditBudgetService,
  FxRatesService,
  { provide: FxSource, useExisting: FxRatesService },
  TwelveDataPriceProvider,
  { provide: UsPriceProvider, useExisting: TwelveDataPriceProvider },
  FetchPricesJob,
  RefreshForeignQuotesJob,
  ForeignListingsRegistry,
];
