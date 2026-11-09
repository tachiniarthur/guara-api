import { Injectable } from "@nestjs/common";
import { Database, type DbExecutor, ServiceDatabase } from "@/infra/database";
import type { FxPair, FxRate } from "./fx-rates";
import type { PriceFetchOptions, PriceProvider, PriceQuote, PriceTarget } from "./price-provider";

/**
 * Peças que mudam de implementação entre os processos. Só o worker grava nas tabelas globais e
 * gasta créditos; a API lê o cache com o papel `guara_api` (policy de leitura global) e, quando
 * falta dado, pede ao worker pela fila (`fetch-prices`). As classes abstratas são o token de
 * injeção, como os clients de `integrations`.
 */

/** Leitura das tabelas globais de preço e câmbio no executor do processo. */
export abstract class PricesReader {
  abstract read<T>(fn: (db: DbExecutor) => Promise<T>): Promise<T>;
}

/** API: transação com o papel `guara_api`, sem usuário (as tabelas são globais). */
@Injectable()
export class ApiPricesReader extends PricesReader {
  constructor(private readonly database: Database) {
    super();
  }

  read<T>(fn: (db: DbExecutor) => Promise<T>): Promise<T> {
    return this.database.asApi(fn);
  }
}

/** Worker: conexão de serviço. */
@Injectable()
export class WorkerPricesReader extends PricesReader {
  constructor(private readonly serviceDb: ServiceDatabase) {
    super();
  }

  read<T>(fn: (db: DbExecutor) => Promise<T>): Promise<T> {
    return this.serviceDb.db.transaction(fn);
  }
}

/** Câmbio: o do momento e o de um dia. Worker busca na fonte; API lê e pede ao worker. */
export abstract class FxSource {
  abstract current(pair: FxPair, now?: Date): Promise<FxRate | null>;
  abstract on(pair: FxPair, day: string, now?: Date): Promise<FxRate | null>;
}

/** Provedor dos EUA no processo (worker: Twelve Data direto; API: cache + fila). */
export abstract class UsPriceProvider implements PriceProvider {
  readonly source = "twelve_data" as const;
  abstract getQuotes(
    targets: PriceTarget[],
    now: Date,
    options?: PriceFetchOptions,
  ): Promise<Map<string, PriceQuote | null>>;
}
