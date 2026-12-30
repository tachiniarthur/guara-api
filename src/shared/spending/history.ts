/** Um mês de entradas e saídas; `null` quando não há conta conectada. */
interface MonthFlow {
  incomeCents: number | null;
  spentCents: number | null;
}

/**
 * Os meses a partir do primeiro com movimento, do mais antigo ao mais novo. Antes dele a pessoa
 * ainda não tinha histórico: contar esses meses como zero puxaria a média para baixo.
 */
export function sinceFirstMovement<Month extends MonthFlow>(months: readonly Month[]): Month[] {
  const first = months.findIndex(({ incomeCents, spentCents }) => incomeCents || spentCents);
  return first < 0 ? [] : months.slice(first);
}
