import { type PurchaseForAnomaly, unusualReasons } from "./detect";

const FIRST = "2026-01-01";
let seq = 0;
const p = (
  occurredOn: string,
  amountCents: number,
  overrides: Partial<PurchaseForAnomaly> = {},
): PurchaseForAnomaly => ({
  id: `t${++seq}`,
  occurredOn,
  occurredAt: new Date(`${occurredOn}T12:00:00-03:00`),
  amountCents,
  categoryId: "groceries",
  merchantKey: "mercado",
  createdAt: `${occurredOn}T15:00:00.000Z`,
  ...overrides,
});
const at = (day: string, time: string) => new Date(`${day}T${time}:00-03:00`);

describe("unusualReasons", () => {
  const groceries = [p("2026-09-05", 30_000), p("2026-09-12", 35_000), p("2026-09-19", 40_000)];

  it("valor: acima de R$ 100 e de 3× a mediana do estabelecimento", () => {
    expect(unusualReasons(p("2026-10-20", 105_001), groceries, FIRST)).toEqual(["amount"]);
    expect(unusualReasons(p("2026-10-20", 105_000), groceries, FIRST)).toEqual([]);
    // Abaixo de R$ 100 nunca é "valor", mesmo 3× a mediana.
    const small = [p("2026-09-01", 1_000), p("2026-09-02", 1_000), p("2026-09-03", 1_000)];
    expect(unusualReasons(p("2026-10-20", 9_000), small, FIRST)).toEqual([]);
  });

  it("valor: sem histórico do estabelecimento, usa a categoria; posto não é comparado com Uber", () => {
    const transport = [
      ...Array.from({ length: 6 }, (_, i) =>
        p(`2026-09-1${i}`, 2_500, { categoryId: "transport", merchantKey: "uber" }),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        p(`2026-09-2${i}`, 24_000, { categoryId: "transport", merchantKey: "shell" }),
      ),
    ];
    const gas = p("2026-10-17", 26_000, { categoryId: "transport", merchantKey: "shell" });
    expect(unusualReasons(gas, transport, FIRST)).toEqual([]);
    const newStation = p("2026-10-17", 26_000, { categoryId: "transport", merchantKey: "posto x" });
    expect(unusualReasons(newStation, transport, FIRST)).toEqual(["amount"]);
  });

  it("madrugada: entre 0h e 5h, acima de R$ 50, sem precedente em 90 dias; sem hora fica fora", () => {
    const night = p("2026-10-20", 8_900, { occurredAt: at("2026-10-20", "03:12") });
    expect(unusualReasons(night, groceries, FIRST)).toEqual(["night"]);
    expect(
      unusualReasons({ ...night, occurredAt: at("2026-10-20", "05:00") }, groceries, FIRST),
    ).toEqual([]);
    expect(unusualReasons({ ...night, amountCents: 5_000 }, groceries, FIRST)).toEqual([]);
    expect(unusualReasons({ ...night, occurredAt: null }, groceries, FIRST)).toEqual([]);
    const usual = [...groceries, p("2026-09-25", 4_000, { occurredAt: at("2026-09-25", "01:30") })];
    expect(unusualReasons(night, usual, FIRST)).toEqual([]);
  });

  it("categoria nova: acima de R$ 300 e sem compra na categoria de cima em 180 dias", () => {
    const pet = p("2026-10-18", 45_000, { categoryId: "pets", merchantKey: "petz" });
    expect(unusualReasons(pet, groceries, FIRST)).toEqual(["new_category"]);
    expect(unusualReasons({ ...pet, amountCents: 30_000 }, groceries, FIRST)).toEqual([]);
    // Subcategoria conta na mãe: Padaria depois de Mercado (ambas Alimentação) não é nova.
    const bakery = p("2026-10-18", 40_000, { categoryId: "bakery", merchantKey: "padaria" });
    const top = (id: string) => (["groceries", "bakery"].includes(id) ? "food" : id);
    expect(unusualReasons(bakery, groceries, FIRST, top)).toEqual([]);
  });

  it("duplicidade: mesmo lugar e valor em até 24 h", () => {
    const first = p("2026-10-20", 12_345, {
      occurredAt: at("2026-10-20", "10:00"),
      merchantKey: "loja",
    });
    const second = { ...first, id: "dup", occurredAt: at("2026-10-21", "09:00") };
    expect(unusualReasons(second, [...groceries, first], FIRST)).toEqual(["duplicate"]);
    const later = { ...second, occurredAt: at("2026-10-21", "11:00") };
    expect(unusualReasons(later, [...groceries, first], FIRST)).toEqual([]);
    // O primeiro do par não é marcado.
    expect(unusualReasons(first, [...groceries, second], FIRST)).toEqual([]);
  });

  it("menos de 30 dias de histórico: nenhum aviso; vários motivos em ordem", () => {
    const big = p("2026-10-20", 300_000, {
      categoryId: "electronics",
      merchantKey: "loja",
      occurredAt: at("2026-10-20", "02:00"),
    });
    expect(unusualReasons(big, groceries, "2026-10-01")).toEqual([]);
    expect(unusualReasons(big, groceries, null)).toEqual([]);
    expect(unusualReasons(big, groceries, FIRST)).toEqual(["night", "new_category"]);
  });

  it("duplicidade: só a segunda é suspeita, também sem hora ou na mesma hora", () => {
    for (const occurredAt of [null, at("2026-10-20", "12:00")]) {
      const first = p("2026-10-20", 4_990, { occurredAt });
      const second = { ...first, id: `${first.id}-2` };
      const lot = [...groceries, first, second];
      expect(unusualReasons(first, lot, FIRST)).toEqual([]);
      expect(unusualReasons(second, lot, FIRST)).toEqual(["duplicate"]);
    }
  });

  it("duplicidade no mesmo dia, sem hora: a suspeita é a que chegou depois, seja qual for o id", () => {
    const late = { occurredAt: null, createdAt: "2026-10-21T09:00:00.000Z" };
    const first = { ...p("2026-10-20", 4_990, { occurredAt: null }), id: "z" };
    const second = { ...first, ...late, id: "a" };
    const history = [...groceries, first, second];
    expect(unusualReasons(second, history, FIRST)).toEqual(["duplicate"]);
    expect(unusualReasons(first, history, FIRST)).toEqual([]);
  });
});
