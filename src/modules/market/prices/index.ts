import { BrapiPriceProvider } from "./brapi.provider";
import { CreditBudgetService } from "./credit-budget.service";
import { FxRatesService } from "./fx-rates.service";
import { PriceRouter } from "./price-router";
import { PricesRepository } from "./prices.repository";
import { PricesService } from "./prices.service";
import { TwelveDataPriceProvider } from "./twelve-data.provider";
import { UsQuotesLicense } from "./us-quotes-license";

export * from "./convert";
export * from "./credit-budget.service";
export * from "./fx-rates.service";
export * from "./price-provider";
export * from "./price-router";
export * from "./prices.repository";
export * from "./prices.service";
export * from "./us-quotes-license";
export { BrapiPriceProvider, TwelveDataPriceProvider };

/** Peças de preços de qualquer mercado; entram no módulo do mercado da API e do worker. */
export const PRICES_PROVIDERS = [
  PricesRepository,
  CreditBudgetService,
  FxRatesService,
  UsQuotesLicense,
  BrapiPriceProvider,
  TwelveDataPriceProvider,
  PriceRouter,
  PricesService,
];
