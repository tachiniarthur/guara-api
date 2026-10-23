import { Injectable, Logger } from "@nestjs/common";
import { AppException, ErrorCode } from "@/common/errors";
import { ServiceDatabase } from "@/infra/database";
import type { FipeVehicleType } from "@/integrations";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type { FipePriceResponse } from "@/shared/schemas";
import { BelongingsRepository, type FipeVehicleRow } from "./belongings.repository";
import { FipeService } from "./fipe.service";

const PAGE = 200;

export interface FipeRefreshResult {
  /** Veículos com valor pela FIPE vistos nesta rodada. */
  vehicles: number;
  /** Consultas distintas à FIPE (tipo + código + ano). */
  lookups: number;
  updated: number;
  /** Código ou ano que a FIPE não tem mais: o valor anterior fica. */
  notFound: number;
  /** Veículos que ficaram com o valor anterior porque a FIPE parou de responder. */
  skipped: number;
}

type Lookup = FipePriceResponse | "not_found";

/**
 * Job `refresh-fipe-values`, no worker (conexão de serviço, sem RLS: cada atualização filtra
 * pelo `user_id` do bem). Atualiza o valor dos veículos da FIPE com a tabela do mês, uma consulta
 * por tipo + código + ano. Se a FIPE parar de responder (fora do ar ou limite diário), a rodada
 * para e os veículos restantes ficam com o último valor salvo; nada é apagado.
 */
@Injectable()
export class FipeRefreshService {
  private readonly logger = new Logger(FipeRefreshService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: BelongingsRepository,
    private readonly fipe: FipeService,
  ) {}

  async refreshAll(now = new Date()): Promise<FipeRefreshResult> {
    const today = dayKeyInSaoPaulo(now);
    const result: FipeRefreshResult = {
      vehicles: 0,
      lookups: 0,
      updated: 0,
      notFound: 0,
      skipped: 0,
    };
    const lookups = new Map<string, Lookup>();
    let upstreamDown = false;
    let after: string | null = null;
    for (;;) {
      const cursor: string | null = after;
      const rows: FipeVehicleRow[] = await this.serviceDb.db.transaction((tx) =>
        this.repository.fipeVehiclesPage(tx, cursor, PAGE),
      );
      for (const row of rows) {
        result.vehicles += 1;
        if (upstreamDown) {
          result.skipped += 1;
          continue;
        }
        const key = `${row.vehicleType}:${row.fipeCode}:${row.yearCode}`;
        let lookup = lookups.get(key);
        if (!lookup) {
          try {
            lookup = await this.lookup(row);
            result.lookups += 1;
            lookups.set(key, lookup);
          } catch (error) {
            if (!(error instanceof AppException)) throw error;
            upstreamDown = true;
            result.skipped += 1;
            this.logger.warn({ code: error.code }, "FIPE sem resposta; a rodada para aqui");
            continue;
          }
        }
        if (lookup === "not_found") {
          result.notFound += 1;
          continue;
        }
        if (await this.apply(row, lookup, today)) result.updated += 1;
      }
      if (rows.length < PAGE) break;
      after = rows[rows.length - 1]!.id;
    }
    return result;
  }

  private async lookup(row: FipeVehicleRow): Promise<Lookup> {
    try {
      const price = await this.fipe.priceByCode(
        row.vehicleType as FipeVehicleType,
        row.fipeCode,
        row.yearCode,
      );
      // Cópia guardada: a FIPE não respondeu agora; não vale como valor do mês.
      if (price.stale) throw AppException.upstreamUnavailable();
      return price;
    } catch (error) {
      if (error instanceof AppException && error.code === ErrorCode.NOT_FOUND) return "not_found";
      throw error;
    }
  }

  /** Grava o valor novo se a tabela mudou. `true` se gravou. */
  private async apply(row: FipeVehicleRow, price: FipePriceResponse, today: string) {
    if (row.fipeReference === price.referenceMonth && row.valueCents === price.priceCents) {
      return false;
    }
    return this.serviceDb.db.transaction((tx) =>
      this.repository.setFipeValue(tx, row.userId, row.id, {
        valueCents: price.priceCents,
        valueDate: today,
        fipeReference: price.referenceMonth,
      }),
    );
  }
}
