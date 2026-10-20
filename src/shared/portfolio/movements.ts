/**
 * Efeito de um aporte ou resgate na posição. O aporte do ano é a soma desses eventos; a
 * correção de uma posição (PATCH) não passa por aqui e não gera evento.
 *
 * - Com quantidade: aporte soma a quantidade e recalcula o preço médio pelo valor pago
 *   (inclui custos); resgate tira a quantidade e mantém o preço médio.
 * - Sem quantidade (CDB, previdência...): a quantidade fica; o aporte soma o valor ao custo,
 *   o resgate tira do custo a mesma fração que tirou do valor atual.
 * - Posição com valor informado pelo usuário: o valor anda junto (± o valor movimentado) e a
 *   data dele passa a ser a da movimentação.
 *
 * TS puro, sem Nest.
 */
import { dec } from "../finance/decimal";

export type MovementKind = "contribution" | "redemption";
export const MOVEMENT_KINDS = ["contribution", "redemption"] as const;

export interface PositionState {
  quantity: string;
  averagePriceCents: number;
  manualValueCents: number | null;
  manualValueDate: string | null;
}

export interface MovementInput {
  kind: MovementKind;
  amountCents: number;
  quantity: string | null;
  occurredOn: string;
}

export type MovementResult =
  | { ok: true; position: PositionState }
  | { ok: false; reason: "quantity_exceeds" | "amount_exceeds" | "no_base" };

/** Quantidade com no máximo 8 casas, como a coluna. */
const quantityText = (value: ReturnType<typeof dec>) => value.toDecimalPlaces(8).toFixed();

const roundCents = (value: ReturnType<typeof dec>) => value.toDecimalPlaces(0).toNumber();

export function applyMovement(position: PositionState, movement: MovementInput): MovementResult {
  const quantity = dec(position.quantity);
  const average = dec(position.averagePriceCents);
  let next: PositionState;

  if (movement.quantity !== null) {
    const delta = dec(movement.quantity);
    if (movement.kind === "contribution") {
      const total = quantity.plus(delta);
      next = {
        ...position,
        quantity: quantityText(total),
        averagePriceCents: roundCents(
          quantity.times(average).plus(movement.amountCents).dividedBy(total),
        ),
      };
    } else {
      if (delta.gt(quantity)) return { ok: false, reason: "quantity_exceeds" };
      next = { ...position, quantity: quantityText(quantity.minus(delta)) };
    }
  } else if (movement.kind === "contribution") {
    if (quantity.isZero()) return { ok: false, reason: "no_base" };
    next = {
      ...position,
      averagePriceCents: roundCents(
        quantity.times(average).plus(movement.amountCents).dividedBy(quantity),
      ),
    };
  } else {
    // Resgate por valor: a fração sai do valor atual (ou do custo, sem valor informado).
    const cost = quantity.times(average);
    const base = position.manualValueCents !== null ? dec(position.manualValueCents) : cost;
    if (base.isZero()) return { ok: false, reason: "no_base" };
    if (dec(movement.amountCents).gt(base)) return { ok: false, reason: "amount_exceeds" };
    const remaining = dec(1).minus(dec(movement.amountCents).dividedBy(base));
    next = { ...position, averagePriceCents: roundCents(average.times(remaining)) };
  }

  if (position.manualValueCents !== null) {
    const signed = movement.kind === "contribution" ? movement.amountCents : -movement.amountCents;
    const value = position.manualValueCents + signed;
    if (value < 0) return { ok: false, reason: "amount_exceeds" };
    next.manualValueCents = value;
    next.manualValueDate =
      position.manualValueDate && position.manualValueDate > movement.occurredOn
        ? position.manualValueDate
        : movement.occurredOn;
  }
  return { ok: true, position: next };
}
