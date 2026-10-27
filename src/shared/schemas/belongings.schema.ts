import { z } from "zod";
import { centsSchema } from "./investments.schema";

export const BELONGING_KINDS = ["real_estate", "vehicle"] as const;
export const belongingKindSchema = z.enum(BELONGING_KINDS);

const day = z.iso.date();
const name = z.string().trim().min(1).max(120);

// --- Tabela FIPE ----------------------------------------------------------------------------

export const FIPE_VEHICLE_TYPES = ["cars", "motorcycles", "trucks"] as const;
export const fipeVehicleTypeSchema = z
  .enum(FIPE_VEHICLE_TYPES)
  .describe("cars: carro; motorcycles: moto; trucks: caminhão");
export type FipeVehicleTypeValue = z.output<typeof fipeVehicleTypeSchema>;

/** Código numérico de marca ou modelo na FIPE ("59", "5940"). */
const fipeId = z.string().regex(/^\d{1,8}$/, "código numérico");
/** Código FIPE do veículo ("005340-6"). */
export const fipeCodeSchema = z.string().regex(/^\d{6}-\d$/, "no formato 005340-6");
/** Código do ano na FIPE: ano-modelo e combustível ("2014-3"; zero km é "32000-1"). */
export const fipeYearCodeSchema = z.string().regex(/^\d{4,5}-\d$/, "no formato 2014-3");

export const fipeBrandsQuerySchema = z.object({ type: fipeVehicleTypeSchema });
export const fipeModelsQuerySchema = fipeBrandsQuerySchema.extend({ brand: fipeId });
export const fipeYearsQuerySchema = fipeModelsQuerySchema.extend({ model: fipeId });
export const fipePriceQuerySchema = fipeYearsQuerySchema.extend({ year: fipeYearCodeSchema });
export type FipeModelsQuery = z.output<typeof fipeModelsQuerySchema>;
export type FipeYearsQuery = z.output<typeof fipeYearsQuerySchema>;
export type FipePriceQuery = z.output<typeof fipePriceQuerySchema>;

const staleFlag = z
  .boolean()
  .describe("true: a FIPE não respondeu e este é o último resultado guardado");

export const fipeOptionListResponseSchema = z.object({
  data: z.array(z.object({ code: z.string(), name: z.string() })),
  stale: staleFlag,
});
export type FipeOptionListResponse = z.output<typeof fipeOptionListResponseSchema>;

export const fipePriceResponseSchema = z.object({
  vehicleType: fipeVehicleTypeSchema,
  fipeCode: z.string(),
  yearCode: z.string(),
  priceCents: z.number().int(),
  referenceMonth: z.string().describe("Mês da tabela FIPE, YYYY-MM"),
  brand: z.string(),
  model: z.string(),
  modelYear: z.number().int().describe("Ano-modelo; 32000 = zero quilômetro"),
  fuel: z.string(),
  stale: staleFlag,
});
export type FipePriceResponse = z.output<typeof fipePriceResponseSchema>;

/** Veículo pela tabela FIPE: o valor vem da FIPE e é atualizado todo mês. */
export const belongingFipeRequestSchema = z.strictObject({
  vehicleType: fipeVehicleTypeSchema,
  fipeCode: fipeCodeSchema,
  yearCode: fipeYearCodeSchema,
});
export type BelongingFipeRequest = z.output<typeof belongingFipeRequestSchema>;

// --- Bens -----------------------------------------------------------------------------------

/**
 * Body de `POST /v1/belongings`. O valor é informado (`valueCents`) ou, para veículo, vem da
 * tabela FIPE (`fipe`); nunca os dois.
 */
export const createBelongingRequestSchema = z
  .strictObject({
    kind: belongingKindSchema,
    name,
    valueCents: centsSchema.optional().describe("Valor informado. Sem ele, envie `fipe`"),
    valueDate: day.optional().describe("Data do valor informado. Padrão: hoje"),
    debtCents: centsSchema.nullable().optional().describe("Saldo devedor (financiamento)"),
    fipe: belongingFipeRequestSchema
      .optional()
      .describe("Só veículo: o valor vem da tabela FIPE e é atualizado todo mês"),
  })
  .superRefine((body, ctx) => {
    if (body.fipe && body.kind !== "vehicle") {
      ctx.addIssue({ code: "custom", path: ["fipe"], message: "a tabela FIPE é só para veículo" });
    }
    if (body.fipe && (body.valueCents !== undefined || body.valueDate !== undefined)) {
      ctx.addIssue({
        code: "custom",
        path: ["valueCents"],
        message: "com a FIPE, o valor e a data vêm da tabela",
      });
    }
    if (!body.fipe && body.valueCents === undefined) {
      ctx.addIssue({ code: "custom", path: ["valueCents"], message: "informe o valor ou a FIPE" });
    }
  });
export type CreateBelongingRequest = z.output<typeof createBelongingRequestSchema>;

/**
 * Body de `PATCH /v1/belongings/:id`. Mudar o valor de um veículo da FIPE o passa para valor
 * informado; `fipe` passa o veículo para a FIPE; `fipe: null` volta para valor informado,
 * mantendo o último valor.
 */
export const updateBelongingRequestSchema = z
  .strictObject({
    name: name.optional(),
    valueCents: centsSchema.optional(),
    valueDate: day.optional(),
    debtCents: centsSchema.nullable().optional(),
    fipe: belongingFipeRequestSchema.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "nada para alterar" })
  .refine((body) => !body.fipe || (body.valueCents === undefined && body.valueDate === undefined), {
    message: "com a FIPE, o valor e a data vêm da tabela",
    path: ["valueCents"],
  });
export type UpdateBelongingRequest = z.output<typeof updateBelongingRequestSchema>;

export const belongingIdParamSchema = z.object({ id: z.uuid() });

export const belongingSchema = z.object({
  id: z.uuid(),
  kind: belongingKindSchema,
  name: z.string(),
  valueCents: z.number().int(),
  valueDate: day,
  valueSource: z.enum(["manual", "fipe"]),
  debtCents: z.number().int().nullable(),
  netCents: z.number().int().describe("Valor − saldo devedor"),
  fipe: z
    .object({
      vehicleType: fipeVehicleTypeSchema,
      fipeCode: z.string(),
      yearCode: z.string(),
      referenceMonth: z.string().nullable().describe("Mês da tabela do último valor, YYYY-MM"),
    })
    .nullable()
    .describe("Só com valueSource = fipe"),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Belonging = z.output<typeof belongingSchema>;

export const belongingTotalsSchema = z.object({
  count: z.number().int(),
  valueCents: z.number().int(),
  debtCents: z.number().int(),
  netCents: z.number().int(),
});
export type BelongingTotals = z.output<typeof belongingTotalsSchema>;

export const belongingListResponseSchema = z.object({
  data: z.array(belongingSchema),
  totals: belongingTotalsSchema,
});
export type BelongingListResponse = z.output<typeof belongingListResponseSchema>;
