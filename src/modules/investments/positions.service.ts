import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { dec } from "@/shared/finance";
import type { CreatePositionRequest, Position, UpdatePositionRequest } from "@/shared/schemas";
import {
  InvestmentsRepository,
  type PositionPatch,
  type PositionRow,
} from "./investments.repository";
import { InvestmentsService } from "./investments.service";
import { assertManual, assertWithinLimit } from "./position-errors";
import { PositionRegistration } from "./position-registration.service";

/** Teto técnico: cada ticker novo entra na atualização de cotações de todos. PROVISÓRIO. */
export const MAX_POSITIONS_PER_USER = 500;

/**
 * Cadastro manual de posições: criar, corrigir, apagar e manter separada de uma igual do Open
 * Finance. A posição que vem da instituição só muda pela sincronização.
 */
@Injectable()
export class PositionsService {
  constructor(
    private readonly database: Database,
    private readonly repository: InvestmentsRepository,
    private readonly registration: PositionRegistration,
    private readonly investments: InvestmentsService,
  ) {}

  async create(userId: string, body: CreatePositionRequest, now = new Date()): Promise<Position> {
    const values = await this.registration.resolve(userId, body, now);
    const row = await this.database.withUser(userId, async (tx) => {
      await this.repository.lockUserPositions(tx, userId);
      if ((await this.repository.countPositions(tx, userId)) >= MAX_POSITIONS_PER_USER) {
        throw AppException.conflict(
          `Você chegou ao limite de ${MAX_POSITIONS_PER_USER} posições. Apague uma para cadastrar outra.`,
        );
      }
      return this.repository.insertPosition(tx, userId, values);
    });
    return this.investments.get(userId, row.id, now);
  }

  /** Correção da posição: muda os dados sem gravar aporte nem resgate. */
  async update(
    userId: string,
    id: string,
    body: UpdatePositionRequest,
    now = new Date(),
  ): Promise<Position> {
    const today = dayKeyInSaoPaulo(now);
    await this.database.withUser(userId, async (tx) => {
      const row = await this.repository.lockPosition(tx, userId, id);
      assertManual(row);
      const patch = toPatch(body, row, today);
      assertWithinLimit(
        {
          quantity: patch.quantity ?? row.quantity,
          averagePriceCents: patch.averagePriceCents ?? row.averagePriceCents,
          manualValueCents:
            patch.manualValueCents === undefined ? row.manualValueCents : patch.manualValueCents,
        },
        "quantity",
      );
      await this.repository.updatePosition(tx, userId, id, patch);
    });
    return this.investments.get(userId, id, now);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.database.withUser(userId, async (tx) => {
      assertManual(await this.repository.lockPosition(tx, userId, id));
      await this.repository.deletePosition(tx, userId, id);
    });
  }

  /** "São investimentos diferentes": o cadastro manual para de aparecer como duplicado. */
  async keepSeparate(userId: string, id: string, now = new Date()): Promise<void> {
    await this.database.withUser(userId, async (tx) => {
      const row = await this.repository.lockPosition(tx, userId, id);
      if (!row) throw AppException.notFound("Não encontramos essa posição.");
      if (row.source !== "manual") {
        throw AppException.conflict("Só o cadastro manual pode ser mantido separado.");
      }
      await this.repository.updatePosition(tx, userId, id, { keptSeparateAt: now });
    });
  }
}

/** O que muda na posição; recusa o que não vale para ela. */
function toPatch(body: UpdatePositionRequest, row: PositionRow, today: string): PositionPatch {
  const { name, assetClass, risk, country, quantity } = body;
  return {
    // Campo ausente fica `undefined`, e o banco não mexe nele.
    name,
    assetClass,
    risk,
    country,
    quantity,
    ...averagePricePatch(body, row),
    ...manualValuePatch(body, row, today),
  };
}

/**
 * Preço médio: em reais para ativo do Brasil. Nos EUA vale o em US$, e o em reais acompanha pelo
 * mesmo câmbio médio que as compras já tinham.
 */
function averagePricePatch(
  { averagePriceCents, originalAveragePrice }: UpdatePositionRequest,
  row: PositionRow,
): PositionPatch {
  if (row.micCode === null) {
    if (originalAveragePrice !== undefined) {
      throw AppException.invalidField(
        "originalAveragePrice",
        "Preço em US$ só para posição dos EUA.",
      );
    }
    return { averagePriceCents };
  }
  if (averagePriceCents !== undefined) {
    throw AppException.invalidField(
      "averagePriceCents",
      "Para ativo dos EUA, informe o preço médio em US$: o em reais é calculado.",
    );
  }
  if (originalAveragePrice === undefined) return {};
  if (row.originalAveragePrice === null || dec(row.originalAveragePrice).isZero()) {
    throw AppException.conflict(
      "Essa posição não tem o câmbio da compra. Apague e cadastre de novo com o preço em US$.",
    );
  }
  const averageRate = dec(row.averagePriceCents).dividedBy(row.originalAveragePrice);
  return {
    originalAveragePrice: dec(originalAveragePrice).toFixed(),
    averagePriceCents: averageRate.times(originalAveragePrice).round().toNumber(),
  };
}

/** Valor informado e a data dele. Só quem tem cotação pode ficar sem valor. */
function manualValuePatch(
  { manualValueCents, manualValueDate }: UpdatePositionRequest,
  row: PositionRow,
  today: string,
): PositionPatch {
  if (manualValueCents === null) {
    if (!row.symbol) {
      throw AppException.invalidField(
        "manualValueCents",
        "Ativo sem cotação precisa de um valor informado.",
      );
    }
    return { manualValueCents: null, manualValueDate: null };
  }
  if (manualValueDate !== undefined && manualValueDate > today) {
    throw AppException.invalidField("manualValueDate", "A data do valor não pode ser futura.");
  }
  if (manualValueCents !== undefined) {
    return { manualValueCents, manualValueDate: manualValueDate ?? today };
  }
  if (manualValueDate !== undefined && row.manualValueCents === null) {
    throw AppException.invalidField("manualValueDate", "Informe o valor junto com a data.");
  }
  return { manualValueDate };
}
