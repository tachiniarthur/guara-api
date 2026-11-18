/**
 * Posição duplicada: o mesmo investimento cadastrado à mão e também chegando pelo Open Finance
 * (a carteira contaria duas vezes). A regra só aponta o par; quem decide é a pessoa (excluir o
 * manual ou manter os dois separados, o que para de avisar sobre aquele manual).
 */
export interface DuplicateCandidate {
  id: string;
  source: "manual" | "malvo";
  instrumentType: string;
  name: string;
  symbol: string | null;
  micCode: string | null;
  issuer: string | null;
  maturesOn: string | null;
  /** A pessoa já disse que o manual é outro investimento. */
  keptSeparate: boolean;
}

export interface DuplicatePair {
  manualId: string;
  openFinanceId: string;
}

/** Nome comparável: sem acento, caixa, espaço ou pontuação ("Banco X S.A." = "banco x sa"). */
export function comparableName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Com ticker: mesmo ticker na mesma bolsa. Sem ticker (renda fixa, fundo, previdência): mesmo
 * tipo e o mesmo nome, ou o mesmo emissor com o mesmo vencimento.
 */
export function isSameInvestment(a: DuplicateCandidate, b: DuplicateCandidate): boolean {
  if (a.symbol || b.symbol) {
    return (
      a.symbol !== null &&
      b.symbol !== null &&
      a.symbol.toUpperCase() === b.symbol.toUpperCase() &&
      (a.micCode ?? null) === (b.micCode ?? null)
    );
  }
  if (a.instrumentType !== b.instrumentType) return false;
  const name = comparableName(a.name);
  if (name !== "" && name === comparableName(b.name)) return true;
  return (
    a.maturesOn !== null &&
    a.maturesOn === b.maturesOn &&
    a.issuer !== null &&
    b.issuer !== null &&
    comparableName(a.issuer) !== "" &&
    comparableName(a.issuer) === comparableName(b.issuer)
  );
}

/** Cada cadastro manual (ainda não mantido separado) com a primeira posição do Open Finance igual. */
export function findDuplicatePairs(positions: DuplicateCandidate[]): DuplicatePair[] {
  const openFinance = positions.filter((p) => p.source === "malvo");
  const pairs: DuplicatePair[] = [];
  for (const manual of positions) {
    if (manual.source !== "manual" || manual.keptSeparate) continue;
    const match = openFinance.find((other) => isSameInvestment(manual, other));
    if (match) pairs.push({ manualId: manual.id, openFinanceId: match.id });
  }
  return pairs;
}
