import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { isUsMicCode } from "@/integrations";
import { MarketService } from "@/modules/market/market.service";
import {
  ForeignAssetsService,
  PricesService,
  UsQuotesLicense,
  toBrlCents,
} from "@/modules/market/prices";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { dec } from "@/shared/finance";
import {
  INSTRUMENT_DEFAULTS,
  INSTRUMENT_LABELS,
  type InstrumentType,
  QUOTED_INSTRUMENTS,
  instrumentLabelInSentence,
} from "@/shared/portfolio";
import type { CreatePositionRequest } from "@/shared/schemas";
import type { NewPosition } from "./investments.repository";
import { assertWithinLimit } from "./position-errors";

/** Tickers que o catálogo conhece mas que não dá para ter em carteira. */
const NOT_HOLDABLE = new Set(["index"]);
/** Instrumentos que podem ter ticker (os cotados e fundo listado). */
const TICKER_INSTRUMENTS: ReadonlySet<InstrumentType> = new Set([...QUOTED_INSTRUMENTS, "fund"]);
/** Ativos dos EUA que podem virar posição (o catálogo da Twelve Data tem mais tipos). */
const US_INSTRUMENTS: ReadonlySet<InstrumentType> = new Set(["stock", "etf"]);

/** O que a bolsa dos EUA acrescenta à posição. */
type ForeignListing = Pick<
  NewPosition,
  "micCode" | "currency" | "originalAveragePrice" | "purchasedOn" | "country"
>;

/** O que os dados do ativo decidem no cadastro: nome, preço médio e bolsa de fora. */
interface ResolvedListing {
  name: string | undefined;
  averagePriceCents: number | undefined;
  foreign: ForeignListing | null;
}

/** Junta os problemas do cadastro para devolver todos de uma vez. */
class RegistrationIssues {
  readonly items: { path: string; code: string; message: string }[] = [];

  add(path: string, message: string): void {
    this.items.push({ path, code: "custom", message });
  }

  addUnless(isValid: boolean, path: string, message: string): void {
    if (!isValid) this.add(path, message);
  }
}

/** Cadastro manual: aplica os padrões do instrumento e as regras de uma posição nova. */
@Injectable()
export class PositionRegistration {
  constructor(
    private readonly market: MarketService,
    private readonly prices: PricesService,
    private readonly foreignAssets: ForeignAssetsService,
    private readonly license: UsQuotesLicense,
  ) {}

  async resolve(userId: string, body: CreatePositionRequest, now: Date): Promise<NewPosition> {
    const today = dayKeyInSaoPaulo(now);
    const issues = new RegistrationIssues();
    const listing =
      body.micCode === undefined
        ? await this.resolveDomestic(userId, body, issues)
        : await this.resolveForeign(userId, body, { today, now, issues });
    const { name, averagePriceCents } = listing;

    checkManualValue(body, today, issues);
    if (!name) issues.add("name", "Informe o nome da posição.");
    const defaults = INSTRUMENT_DEFAULTS[body.instrumentType];
    const assetClass = body.assetClass ?? defaults.assetClass;
    if (!assetClass) issues.add("assetClass", "Escolha a classe do ativo.");
    const risk = body.risk ?? defaults.risk;
    if (!risk) issues.add("risk", "Escolha o risco do ativo.");

    const [firstIssue] = issues.items;
    if (firstIssue) throw AppException.validation(firstIssue.message, issues.items);
    if (!name || averagePriceCents === undefined || !assetClass || !risk) {
      throw new Error("cadastro de posição incompleto sem problema registrado");
    }
    const manualValueCents = body.manualValueCents ?? null;
    assertWithinLimit({ quantity: body.quantity, averagePriceCents, manualValueCents }, "quantity");
    return {
      assetClass,
      instrumentType: body.instrumentType,
      name,
      symbol: body.symbol ?? null,
      risk,
      quantity: body.quantity,
      averagePriceCents,
      manualValueCents,
      manualValueDate: manualValueCents === null ? null : (body.manualValueDate ?? today),
      country: body.country === undefined ? defaults.country : body.country,
      ...listing.foreign,
      source: "manual",
      externalId: null,
    };
  }

  /** Ativo do Brasil: com ticker, precisa estar no catálogo e ser do tipo informado. */
  private async resolveDomestic(
    userId: string,
    body: CreatePositionRequest,
    issues: RegistrationIssues,
  ): Promise<ResolvedListing> {
    if (body.originalAveragePrice !== undefined) {
      issues.add(
        "originalAveragePrice",
        "Preço em US$ só para ativo dos EUA: informe a bolsa (micCode).",
      );
    }
    if (body.averagePriceCents === undefined) {
      issues.add("averagePriceCents", "Informe o preço médio.");
    }
    const catalogName = await this.checkCatalogTicker(userId, body, issues);
    return {
      name: body.name ?? catalogName,
      averagePriceCents: body.averagePriceCents,
      foreign: null,
    };
  }

  /** Confere o ticker no catálogo da B3 e devolve o nome do ativo. */
  private async checkCatalogTicker(
    userId: string,
    { symbol, instrumentType }: CreatePositionRequest,
    issues: RegistrationIssues,
  ): Promise<string | undefined> {
    if (!symbol) {
      if (QUOTED_INSTRUMENTS.has(instrumentType)) {
        issues.add("symbol", "Informe o ticker do ativo.");
      }
      return undefined;
    }
    if (!TICKER_INSTRUMENTS.has(instrumentType)) {
      issues.add(
        "symbol",
        `${INSTRUMENT_LABELS[instrumentType]} não tem ticker: deixe o campo vazio.`,
      );
      return undefined;
    }
    const asset = (await this.market.findAssets(userId, [symbol])).get(symbol);
    if (!asset) {
      issues.add("symbol", "Não encontramos esse ativo.");
    } else if (NOT_HOLDABLE.has(asset.assetType)) {
      issues.add("symbol", "Índices não podem virar posição.");
    } else if (asset.assetType !== instrumentType) {
      const catalogLabel = instrumentLabelInSentence(asset.assetType as InstrumentType);
      issues.add("instrumentType", `${symbol} é ${catalogLabel} no catálogo.`);
    }
    return asset?.name;
  }

  /**
   * Ativo dos EUA: confere a bolsa, a licença dos dados e o ticker (busca no worker) e converte o
   * preço médio em US$ para reais pelo dólar do dia da compra. Sem o câmbio do dia, 503 (não dá
   * para calcular o custo sem inventar).
   */
  private async resolveForeign(
    userId: string,
    body: CreatePositionRequest,
    { today, now, issues }: { today: string; now: Date; issues: RegistrationIssues },
  ): Promise<ResolvedListing> {
    const unresolved: ResolvedListing = {
      name: body.name,
      averagePriceCents: body.averagePriceCents,
      foreign: null,
    };
    const { micCode, symbol, purchasedOn, originalAveragePrice } = body;
    checkForeignFields(body, today, this.license.allows(userId), issues);
    if (issues.items.length > 0) return unresolved;
    if (!micCode || !symbol || !purchasedOn || !originalAveragePrice) return unresolved;

    const asset = await this.foreignAssets.find(symbol, micCode);
    if (!asset) {
      issues.add("symbol", "Não encontramos esse ativo nessa bolsa dos EUA.");
      return unresolved;
    }
    if (asset.instrumentType !== body.instrumentType) {
      const assetLabel = instrumentLabelInSentence(asset.instrumentType as InstrumentType);
      issues.add("instrumentType", `${symbol} é ${assetLabel} na bolsa.`);
      return unresolved;
    }
    const fx = await this.prices.fxOn(purchasedOn, now);
    const averagePriceCents = toBrlCents(originalAveragePrice, asset.currency, fx);
    if (averagePriceCents === null) {
      throw AppException.upstreamUnavailable(
        "Não conseguimos o dólar do dia da compra. Tente de novo mais tarde.",
      );
    }
    return {
      name: body.name ?? asset.name,
      averagePriceCents,
      foreign: {
        micCode,
        currency: asset.currency,
        originalAveragePrice: dec(originalAveragePrice).toFixed(),
        purchasedOn,
        country: "US",
      },
    };
  }
}

function checkManualValue(
  body: CreatePositionRequest,
  today: string,
  issues: RegistrationIssues,
): void {
  if (!body.symbol && body.manualValueCents === undefined) {
    issues.add("manualValueCents", "Informe o valor atual: este ativo não tem cotação.");
  }
  if (body.manualValueDate !== undefined && body.manualValueCents === undefined) {
    issues.add("manualValueDate", "Informe o valor junto com a data.");
  }
  if (body.manualValueDate && body.manualValueDate > today) {
    issues.add("manualValueDate", "A data do valor não pode ser futura.");
  }
}

function checkForeignFields(
  body: CreatePositionRequest,
  today: string,
  isLicensed: boolean,
  issues: RegistrationIssues,
): void {
  issues.addUnless(
    body.micCode !== undefined && isUsMicCode(body.micCode),
    "micCode",
    "Por enquanto cotamos só as bolsas dos EUA (XNAS, XNYS, ARCX, BATS, XASE).",
  );
  issues.addUnless(
    isLicensed,
    "micCode",
    "Ativos dos EUA ainda não estão liberados para a sua conta.",
  );
  issues.addUnless(
    US_INSTRUMENTS.has(body.instrumentType),
    "instrumentType",
    "Nos EUA, cadastre ações ou ETFs.",
  );
  issues.addUnless(body.symbol !== undefined, "symbol", "Informe o ticker do ativo.");
  issues.addUnless(
    body.originalAveragePrice !== undefined,
    "originalAveragePrice",
    "Informe o preço médio em US$.",
  );
  issues.addUnless(
    body.averagePriceCents === undefined,
    "averagePriceCents",
    "Para ativo dos EUA, informe o preço médio em US$: o em reais é calculado.",
  );
  issues.addUnless(
    body.purchasedOn !== undefined,
    "purchasedOn",
    "Informe o dia da compra: o preço médio em reais usa o dólar desse dia.",
  );
  issues.addUnless(
    !body.purchasedOn || body.purchasedOn <= today,
    "purchasedOn",
    "A data da compra não pode ser futura.",
  );
}
