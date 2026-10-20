/**
 * Classes de ativo usadas no perfil de investidor (alocação-alvo) e na carteira. Os valores são
 * estáveis: viram coluna no banco e chave no front.
 */
export const ASSET_CLASSES = ["fixed_income", "equities", "real_estate", "alternatives"] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  fixed_income: "Renda fixa",
  equities: "Renda variável",
  real_estate: "Imobiliário",
  alternatives: "Alternativos",
};

/**
 * Porcentagem por classe, como string decimal com duas casas ("40.00"), igual ao `numeric` do
 * banco. Nunca `number`, para não passar por float.
 */
export type AllocationByClass = Record<AssetClass, string>;
