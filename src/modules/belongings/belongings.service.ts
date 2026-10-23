import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type {
  Belonging,
  BelongingFipeRequest,
  BelongingListResponse,
  CreateBelongingRequest,
  FipePriceResponse,
  UpdateBelongingRequest,
} from "@/shared/schemas";
import { BelongingsTotals } from "./belongings-totals.service";
import {
  type BelongingRow,
  BelongingsRepository,
  type NewBelonging,
} from "./belongings.repository";
import { FipeService } from "./fipe.service";

function invalid(path: string, message: string): AppException {
  return AppException.validation(message, [{ path, code: "custom", message }]);
}

const futureDate = () => invalid("valueDate", "A data do valor não pode ser futura.");

/** Colunas da FIPE limpas: o bem volta (ou fica) com valor informado. */
const MANUAL_SOURCE = {
  valueSource: "manual",
  fipeVehicleType: null,
  fipeCode: null,
  fipeYearCode: null,
  fipeReference: null,
} satisfies Partial<NewBelonging>;

/** Valor, data e colunas de um veículo pela tabela FIPE. */
function fipeValues(fipe: BelongingFipeRequest, price: FipePriceResponse, today: string) {
  return {
    valueSource: "fipe",
    valueCents: price.priceCents,
    valueDate: today,
    fipeVehicleType: fipe.vehicleType,
    fipeCode: fipe.fipeCode,
    fipeYearCode: fipe.yearCode,
    fipeReference: price.referenceMonth,
  } satisfies Partial<NewBelonging>;
}

function toBelonging(row: BelongingRow): Belonging {
  const fipe =
    row.valueSource === "fipe" && row.fipeVehicleType && row.fipeCode && row.fipeYearCode
      ? {
          vehicleType: row.fipeVehicleType as NonNullable<Belonging["fipe"]>["vehicleType"],
          fipeCode: row.fipeCode,
          yearCode: row.fipeYearCode,
          referenceMonth: row.fipeReference,
        }
      : null;
  return {
    id: row.id,
    kind: row.kind as Belonging["kind"],
    name: row.name,
    valueCents: row.valueCents,
    valueDate: row.valueDate,
    valueSource: row.valueSource as Belonging["valueSource"],
    debtCents: row.debtCents,
    netCents: row.valueCents - (row.debtCents ?? 0),
    fipe,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Bens (imóveis e veículos). Entram no patrimônio total, nunca na alocação do perfil. O valor é
 * informado pelo usuário ou, para veículo, vem da tabela FIPE (atualizado todo mês pelo worker).
 */
@Injectable()
export class BelongingsService {
  constructor(
    private readonly database: Database,
    private readonly repository: BelongingsRepository,
    private readonly totals: BelongingsTotals,
    private readonly fipe: FipeService,
  ) {}

  async list(userId: string): Promise<BelongingListResponse> {
    return this.database.withUser(userId, async (tx) => {
      const rows = await this.repository.list(tx, userId);
      return { data: rows.map(toBelonging), totals: await this.totals.of(tx, userId) };
    });
  }

  async get(userId: string, id: string): Promise<Belonging> {
    const row = await this.database.withUser(userId, (tx) => this.repository.find(tx, userId, id));
    if (!row) throw AppException.notFound("Não encontramos esse bem.");
    return toBelonging(row);
  }

  async create(userId: string, body: CreateBelongingRequest, now = new Date()): Promise<Belonging> {
    const today = dayKeyInSaoPaulo(now);
    let values: NewBelonging;
    if (body.fipe) {
      const { vehicleType, fipeCode, yearCode } = body.fipe;
      const price = await this.fipe.priceByCode(vehicleType, fipeCode, yearCode);
      values = {
        kind: body.kind,
        name: body.name,
        debtCents: body.debtCents ?? null,
        ...fipeValues(body.fipe, price, today),
      };
    } else {
      const valueDate = body.valueDate ?? today;
      if (valueDate > today) throw futureDate();
      if (body.valueCents === undefined) throw invalid("valueCents", "Informe o valor ou a FIPE.");
      values = {
        kind: body.kind,
        name: body.name,
        valueCents: body.valueCents,
        valueDate,
        valueSource: "manual",
        debtCents: body.debtCents ?? null,
      };
    }
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.insert(tx, userId, values),
    );
    return toBelonging(row);
  }

  async update(
    userId: string,
    id: string,
    body: UpdateBelongingRequest,
    now = new Date(),
  ): Promise<Belonging> {
    const today = dayKeyInSaoPaulo(now);
    // A FIPE é consultada antes da transação, para não segurar o banco durante a chamada.
    const price = body.fipe
      ? await this.fipe.priceByCode(body.fipe.vehicleType, body.fipe.fipeCode, body.fipe.yearCode)
      : null;
    const row = await this.database.withUser(userId, async (tx) => {
      const current = await this.repository.find(tx, userId, id);
      if (!current) return null;
      return this.repository.update(tx, userId, id, this.patchFor(current, body, price, today));
    });
    if (!row) throw AppException.notFound("Não encontramos esse bem.");
    return toBelonging(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.database.withUser(userId, (tx) =>
      this.repository.remove(tx, userId, id),
    );
    if (!deleted) throw AppException.notFound("Não encontramos esse bem.");
  }

  private patchFor(
    current: BelongingRow,
    body: UpdateBelongingRequest,
    price: FipePriceResponse | null,
    today: string,
  ): Partial<NewBelonging> {
    const patch: Partial<NewBelonging> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.debtCents !== undefined) patch.debtCents = body.debtCents;

    if (body.fipe && price) {
      if (current.kind !== "vehicle") throw invalid("fipe", "A tabela FIPE é só para veículo.");
      return { ...patch, ...fipeValues(body.fipe, price, today) };
    }

    // Valor informado num veículo da FIPE, ou `fipe: null`: passa para valor informado.
    const toManual =
      body.fipe === null || (body.valueCents !== undefined && current.valueSource === "fipe");
    if (toManual) Object.assign(patch, MANUAL_SOURCE);
    if (body.valueCents !== undefined) {
      patch.valueCents = body.valueCents;
      patch.valueDate = body.valueDate ?? today;
    } else if (body.valueDate !== undefined) {
      if (current.valueSource === "fipe" && !toManual) {
        throw invalid("valueDate", "A data do valor vem da tabela FIPE.");
      }
      patch.valueDate = body.valueDate;
    }
    if (patch.valueDate && patch.valueDate > today) throw futureDate();
    return patch;
  }
}
