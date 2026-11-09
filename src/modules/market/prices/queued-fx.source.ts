import { Injectable } from "@nestjs/common";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { FxSource, PricesReader } from "./access";
import {
  type FxPair,
  type FxRate,
  closeAnswers,
  closeWindowStart,
  isSpotFresh,
  toFxRate,
} from "./fx-rates";
import { PriceFetchRequester } from "./price-fetch.requester";
import { PricesRepository } from "./prices.repository";

/**
 * Câmbio no processo HTTP: lê `fx_rates` e, quando falta ou venceu, pede ao worker e lê de novo.
 * Mesmas regras do `FxRatesService` (que roda no worker); sem dado, `null`.
 */
@Injectable()
export class QueuedFxSource extends FxSource {
  constructor(
    private readonly reader: PricesReader,
    private readonly repository: PricesRepository,
    private readonly requester: PriceFetchRequester,
  ) {
    super();
  }

  async current(pair: FxPair, now = new Date()): Promise<FxRate | null> {
    const spot = () => this.reader.read((db) => this.repository.latestFxRate(db, pair, "spot"));
    const saved = await spot();
    if (saved && isSpotFresh(saved, now)) return toFxRate(saved);
    await this.requester.request({ fxCurrent: true }, now);
    const fresh = (await spot()) ?? saved;
    if (fresh) return toFxRate(fresh);
    const close = await this.reader.read((db) =>
      this.repository.latestFxRate(db, pair, "close", { onOrBefore: dayKeyInSaoPaulo(now) }),
    );
    return close ? toFxRate(close) : null;
  }

  async on(pair: FxPair, day: string, now = new Date()): Promise<FxRate | null> {
    if (day >= dayKeyInSaoPaulo(now)) return this.current(pair, now);
    const close = () =>
      this.reader.read((db) =>
        this.repository.latestFxRate(db, pair, "close", {
          onOrBefore: day,
          notBefore: closeWindowStart(day),
        }),
      );
    const saved = await close();
    if (saved && closeAnswers(saved, day)) return toFxRate(saved);
    await this.requester.request({ fxDays: [day] }, now);
    const fresh = (await close()) ?? saved;
    return fresh ? toFxRate(fresh) : null;
  }
}
