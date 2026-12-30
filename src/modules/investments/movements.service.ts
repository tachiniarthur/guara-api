import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database, type DbExecutor } from "@/infra/database";
import { PricesService, toBrlCents } from "@/modules/market/prices";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import {
  type PositionState,
  type MovementFailure,
  applyMovement,
  applyOriginalAverage,
} from "@/shared/portfolio";
import type { CreateMovementRequest, MovementResponse } from "@/shared/schemas";
import {
  InvestmentsRepository,
  type MovementRow,
  type PositionRow,
} from "./investments.repository";
import { InvestmentsService } from "./investments.service";
import { assertManual, assertWithinLimit } from "./position-errors";
import { toMovement } from "./position.mapper";

/** Campo e mensagem de cada movimentação que a posição não comporta. */
const FAILURES: Record<MovementFailure, [path: string, message: string]> = {
  quantity_exceeds: ["quantity", "A quantidade resgatada é maior que a da posição."],
  amount_exceeds: ["amountCents", "O valor resgatado é maior que o valor atual da posição."],
  no_base: ["quantity", "A posição está zerada: informe a quantidade."],
};

/** Aportes e resgates das posições cadastradas à mão. */
@Injectable()
export class MovementsService {
  constructor(
    private readonly database: Database,
    private readonly repository: InvestmentsRepository,
    private readonly prices: PricesService,
    private readonly investments: InvestmentsService,
  ) {}

  /** Atualiza quantidade e preço médio e grava o evento, na mesma transação. */
  async add(
    userId: string,
    positionId: string,
    body: CreateMovementRequest,
    now = new Date(),
  ): Promise<MovementResponse> {
    if (body.occurredOn > dayKeyInSaoPaulo(now)) {
      throw AppException.invalidField("occurredOn", "A data da movimentação não pode ser futura.");
    }
    // O câmbio do dia sai antes da transação, que trava a linha.
    const convertedCents = await this.convertOriginalAmount(body, now);
    const movement = await this.database.withUser(userId, async (tx) => {
      const row = await this.repository.lockPosition(tx, userId, positionId);
      assertManual(row);
      assertMovementFits(row, body);
      const amountCents = convertedCents ?? body.amountCents;
      if (amountCents === undefined) {
        throw AppException.invalidField("amountCents", "Informe o valor.");
      }
      return this.apply(tx, row, { ...body, amountCents });
    });
    return {
      movement: toMovement(movement),
      position: await this.investments.get(userId, positionId, now),
    };
  }

  /** Valor em US$ (posição dos EUA) em centavos de real; `null` quando veio em reais. */
  private async convertOriginalAmount(
    { originalAmount, amountCents, occurredOn }: CreateMovementRequest,
    now: Date,
  ): Promise<number | null> {
    if (originalAmount === undefined) return null;
    if (amountCents !== undefined) {
      throw AppException.invalidField(
        "amountCents",
        "Informe o valor em reais ou em US$, não os dois.",
      );
    }
    const fx = await this.prices.fxOn(occurredOn, now);
    const convertedCents = toBrlCents(originalAmount, "USD", fx);
    if (convertedCents === null) {
      throw AppException.upstreamUnavailable(
        "Não conseguimos o dólar do dia da movimentação. Tente de novo mais tarde.",
      );
    }
    return convertedCents;
  }

  private async apply(
    tx: DbExecutor,
    row: PositionRow,
    movement: CreateMovementRequest & { amountCents: number },
  ): Promise<MovementRow> {
    const { kind, amountCents, occurredOn } = movement;
    const quantity = movement.quantity ?? null;
    const result = applyMovement(toPositionState(row), {
      kind,
      amountCents,
      quantity,
      occurredOn,
    });
    if (!result.ok) throw AppException.invalidField(...FAILURES[result.reason]);
    assertWithinLimit(result.position, "amountCents");
    await this.repository.updatePosition(tx, row.userId, row.id, {
      ...result.position,
      originalAveragePrice: nextOriginalAverage(row, movement),
    });
    return this.repository.insertMovement(tx, row.userId, {
      positionId: row.id,
      kind,
      amountCents,
      quantity,
      occurredOn,
    });
  }
}

/** Confere se a movimentação veio com a quantidade e na moeda que a posição pede. */
function assertMovementFits(row: PositionRow, body: CreateMovementRequest): void {
  if (row.symbol && body.quantity === undefined) {
    throw AppException.invalidField("quantity", "Informe a quantidade: este ativo tem cotação.");
  }
  if (row.micCode && body.originalAmount === undefined) {
    throw AppException.invalidField(
      "originalAmount",
      "Informe o valor em US$: a posição é dos EUA.",
    );
  }
  if (!row.micCode && body.originalAmount !== undefined) {
    throw AppException.invalidField("originalAmount", "Valor em US$ só para posição dos EUA.");
  }
}

const toPositionState = (row: PositionRow): PositionState => ({
  quantity: row.quantity,
  averagePriceCents: row.averagePriceCents,
  manualValueCents: row.manualValueCents,
  manualValueDate: row.manualValueDate,
});

/** Preço médio em US$ depois do movimento; ativo do Brasil não tem. */
function nextOriginalAverage(
  { quantity, originalAveragePrice }: PositionRow,
  movement: CreateMovementRequest,
): string | null {
  if (
    originalAveragePrice === null ||
    movement.originalAmount === undefined ||
    movement.quantity === undefined
  ) {
    return originalAveragePrice;
  }
  return applyOriginalAverage(
    { quantity, originalAveragePrice },
    { kind: movement.kind, quantity: movement.quantity, originalAmount: movement.originalAmount },
  );
}
