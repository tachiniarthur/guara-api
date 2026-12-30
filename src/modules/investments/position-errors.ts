import { AppException } from "@/common/errors";
import { exceedsAmountLimit } from "@/shared/portfolio";
import type { PositionRow } from "./investments.repository";

/** Recusa a posição que passa do teto por posição, em vez de estourar o `bigint` no banco. */
export function assertWithinLimit(
  position: { quantity: string; averagePriceCents: number; manualValueCents: number | null },
  path: string,
): void {
  if (exceedsAmountLimit(position)) {
    throw AppException.invalidField(path, "O valor da posição passa do limite de R$ 100 bilhões.");
  }
}

/**
 * Só o cadastro manual muda pela pessoa: a posição do Open Finance é o que a instituição informa,
 * e uma mudança à mão divergiria até a próxima sincronização desfazer.
 */
export function assertManual(row: PositionRow | null): asserts row is PositionRow {
  if (!row) throw AppException.notFound("Não encontramos essa posição.");
  if (row.source !== "manual") {
    throw AppException.conflict(
      "Essa posição vem da instituição pelo Open Finance e só muda por lá.",
    );
  }
}
