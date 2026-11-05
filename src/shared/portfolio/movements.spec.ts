import { applyMovement, flowSign, type PositionState } from "./movements";

const stock: PositionState = {
  quantity: "100",
  averagePriceCents: 3000,
  manualValueCents: null,
  manualValueDate: null,
};
const cdb: PositionState = {
  quantity: "1",
  averagePriceCents: 100000,
  manualValueCents: 120000,
  manualValueDate: "2026-09-30",
};

describe("applyMovement", () => {
  it("aporte com quantidade recalcula o preço médio pelo valor pago", () => {
    expect(
      applyMovement(stock, {
        kind: "contribution",
        amountCents: 400000,
        quantity: "100",
        occurredOn: "2026-10-01",
      }),
    ).toEqual({ ok: true, position: { ...stock, quantity: "200", averagePriceCents: 3500 } });
  });

  it("resgate com quantidade mantém o preço médio", () => {
    expect(
      applyMovement(stock, {
        kind: "redemption",
        amountCents: 160000,
        quantity: "40",
        occurredOn: "2026-10-01",
      }),
    ).toEqual({ ok: true, position: { ...stock, quantity: "60" } });
  });

  it("resgate de mais do que tem é recusado", () => {
    expect(
      applyMovement(stock, {
        kind: "redemption",
        amountCents: 1,
        quantity: "100.00000001",
        occurredOn: "2026-10-01",
      }),
    ).toEqual({ ok: false, reason: "quantity_exceeds" });
  });

  it("aporte por valor soma ao custo e ao valor informado", () => {
    expect(
      applyMovement(cdb, {
        kind: "contribution",
        amountCents: 50000,
        quantity: null,
        occurredOn: "2026-10-10",
      }),
    ).toEqual({
      ok: true,
      position: {
        quantity: "1",
        averagePriceCents: 150000,
        manualValueCents: 170000,
        manualValueDate: "2026-10-10",
      },
    });
  });

  it("resgate por valor tira a mesma fração do custo", () => {
    // 30.000 de 120.000 = 25%: custo 100.000 vira 75.000.
    expect(
      applyMovement(cdb, {
        kind: "redemption",
        amountCents: 30000,
        quantity: null,
        occurredOn: "2026-10-10",
      }),
    ).toEqual({
      ok: true,
      position: {
        quantity: "1",
        averagePriceCents: 75000,
        manualValueCents: 90000,
        manualValueDate: "2026-10-10",
      },
    });
  });

  it("resgate por valor maior que o valor atual é recusado", () => {
    expect(
      applyMovement(cdb, {
        kind: "redemption",
        amountCents: 120001,
        quantity: null,
        occurredOn: "2026-10-10",
      }),
    ).toEqual({ ok: false, reason: "amount_exceeds" });
  });

  it("movimentação antiga não volta a data do valor informado", () => {
    const result = applyMovement(cdb, {
      kind: "contribution",
      amountCents: 100,
      quantity: null,
      occurredOn: "2026-09-01",
    });
    expect(result.ok && result.position.manualValueDate).toBe("2026-09-30");
  });
});

describe("flowSign", () => {
  it("aporte entra, resgate, amortização e juros pagos saem; imposto e portabilidade não são fluxo", () => {
    expect(
      ["contribution", "redemption", "amortization", "interest", "tax", "transfer"].map(flowSign),
    ).toEqual([1, -1, -1, -1, 0, 0]);
  });
});
