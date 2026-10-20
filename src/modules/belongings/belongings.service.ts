import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type {
  Belonging,
  BelongingListResponse,
  CreateBelongingRequest,
  UpdateBelongingRequest,
} from "@/shared/schemas";
import { BelongingsTotals } from "./belongings-totals.service";
import {
  type BelongingRow,
  BelongingsRepository,
  type NewBelonging,
} from "./belongings.repository";

function futureDate(): AppException {
  const message = "A data do valor não pode ser futura.";
  return AppException.validation(message, [{ path: "valueDate", code: "custom", message }]);
}

function toBelonging(row: BelongingRow): Belonging {
  return {
    id: row.id,
    kind: row.kind as Belonging["kind"],
    name: row.name,
    valueCents: row.valueCents,
    valueDate: row.valueDate,
    valueSource: row.valueSource as Belonging["valueSource"],
    debtCents: row.debtCents,
    netCents: row.valueCents - (row.debtCents ?? 0),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Bens (imóveis e veículos) com valor e saldo devedor informados. Entram no patrimônio total,
 * nunca na alocação do perfil. Veículo pela tabela FIPE fica para depois (colunas prontas).
 */
@Injectable()
export class BelongingsService {
  constructor(
    private readonly database: Database,
    private readonly repository: BelongingsRepository,
    private readonly totals: BelongingsTotals,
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
    const valueDate = body.valueDate ?? today;
    if (valueDate > today) throw futureDate();
    const values: NewBelonging = {
      kind: body.kind,
      name: body.name,
      valueCents: body.valueCents,
      valueDate,
      valueSource: "manual",
      debtCents: body.debtCents ?? null,
    };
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
    const patch: Partial<NewBelonging> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.debtCents !== undefined) patch.debtCents = body.debtCents;
    if (body.valueCents !== undefined) {
      patch.valueCents = body.valueCents;
      patch.valueDate = body.valueDate ?? today;
    } else if (body.valueDate !== undefined) {
      patch.valueDate = body.valueDate;
    }
    if (patch.valueDate && patch.valueDate > today) throw futureDate();
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.update(tx, userId, id, patch),
    );
    if (!row) throw AppException.notFound("Não encontramos esse bem.");
    return toBelonging(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.database.withUser(userId, (tx) =>
      this.repository.remove(tx, userId, id),
    );
    if (!deleted) throw AppException.notFound("Não encontramos esse bem.");
  }
}
