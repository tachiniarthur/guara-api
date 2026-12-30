import { AppException } from "@/common/errors";
import { exceedsAmountLimit } from "@/shared/portfolio";

/** Recusa com o campo do formulário que precisa mudar. */
export function invalidField(path: string, message: string): AppException {
  return AppException.validation(message, [{ path, code: "custom", message }]);
}

/** Recusa a posição que passa do teto por posição, em vez de estourar o `bigint` no banco. */
export function assertWithinLimit(
  position: { quantity: string; averagePriceCents: number; manualValueCents: number | null },
  path: string,
): void {
  if (exceedsAmountLimit(position)) {
    throw invalidField(path, "O valor da posição passa do limite de R$ 100 bilhões.");
  }
}
