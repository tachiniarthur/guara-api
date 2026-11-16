import { z } from "zod";

/** Telas com layout editável. */
export const LAYOUT_SCREENS = ["home", "spending"] as const;
export const layoutScreenSchema = z.enum(LAYOUT_SCREENS);
export type LayoutScreen = z.output<typeof layoutScreenSchema>;

/**
 * Tamanho do bloco na grade de 12 colunas do desktop: `xs` 1/4, `s` 1/3, `m` 1/2, `l` 2/3,
 * `xl` a largura toda. No tablet e no celular cada app adapta (o celular tem uma coluna só).
 */
export const LAYOUT_SIZES = ["xs", "s", "m", "l", "xl"] as const;
export const layoutSizeSchema = z.enum(LAYOUT_SIZES);

/**
 * Altura do bloco: `short` (baixo, o resto rola dentro do bloco ou esmaece), `auto` (a do
 * conteúdo) ou `tall` (mais alto). Opcional: layouts salvos antes valem `auto` (ou `short` com
 * `compact`).
 */
export const LAYOUT_HEIGHTS = ["short", "auto", "tall"] as const;
export const layoutHeightSchema = z.enum(LAYOUT_HEIGHTS);

export const layoutBlockSchema = z.strictObject({
  id: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .describe('Id do bloco no app (ex.: "metas")'),
  size: layoutSizeSchema,
  hidden: z.boolean(),
  /** Celular: bloco com altura reduzida (formato antigo; o novo usa `height`). */
  compact: z.boolean(),
  height: layoutHeightSchema.optional(),
  /**
   * Legado: largura livre no desktop, em colunas da grade de 12. Os fronts removeram a edição de
   * largura (a largura é sempre a do design) e ignoram este campo ao ler; segue aceito para não
   * quebrar layouts já salvos.
   */
  columns: z.number().int().min(1).max(12).optional(),
  /**
   * Altura mínima escolhida, em px (o bloco nunca corta o conteúdo; gráficos crescem até ela).
   * Ausente: a altura do conteúdo.
   */
  minHeight: z.number().int().min(80).max(2000).optional(),
});
export type LayoutBlock = z.output<typeof layoutBlockSchema>;

export const layoutScreenParamSchema = z.object({ screen: layoutScreenSchema });

/** Body de `PUT /v1/me/layouts/:screen`: os blocos na ordem da tela. */
export const saveLayoutRequestSchema = z.strictObject({
  version: z.number().int().min(1).max(1000),
  blocks: z
    .array(layoutBlockSchema)
    .max(50)
    .refine((blocks) => new Set(blocks.map((b) => b.id)).size === blocks.length, {
      message: "bloco repetido",
    }),
});
export type SaveLayoutRequest = z.output<typeof saveLayoutRequestSchema>;

/** Layout salvo; sem personalização, `version` e `blocks` vêm `null` (o app usa o padrão). */
export const layoutResponseSchema = z.object({
  screen: layoutScreenSchema,
  version: z.number().int().nullable(),
  blocks: z.array(layoutBlockSchema).nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type LayoutResponse = z.output<typeof layoutResponseSchema>;
