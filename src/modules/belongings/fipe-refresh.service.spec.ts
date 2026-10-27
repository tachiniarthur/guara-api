import { AppException } from "@/common/errors";
import type { ServiceDatabase } from "@/infra/database";
import type { FipePriceResponse } from "@/shared/schemas";
import type { BelongingsRepository, FipeVehicleRow } from "./belongings.repository";
import { FipeRefreshService } from "./fipe-refresh.service";
import type { FipeService } from "./fipe.service";

const NOW = new Date("2026-11-03T09:00:00Z");

function vehicle(
  id: string,
  fipeCode: string,
  extra: Partial<FipeVehicleRow> = {},
): FipeVehicleRow {
  return {
    id,
    userId: `user-${id}`,
    vehicleType: "cars",
    fipeCode,
    yearCode: "2014-3",
    valueCents: 9_000_000,
    fipeReference: "2026-10",
    ...extra,
  };
}

function price(fipeCode: string, priceCents: number, stale = false): FipePriceResponse {
  return {
    vehicleType: "cars",
    fipeCode,
    yearCode: "2014-3",
    priceCents,
    referenceMonth: "2026-11",
    brand: "",
    model: "",
    modelYear: 2014,
    fuel: "",
    stale,
  };
}

function setup(rows: FipeVehicleRow[], priceOf: (code: string) => Promise<FipePriceResponse>) {
  const writes: Array<{ userId: string; id: string; valueCents: number; valueDate: string }> = [];
  const lookups: string[] = [];
  const repository = {
    fipeVehiclesPage: (_db: unknown, after: string | null, limit: number) =>
      Promise.resolve(rows.filter((row) => after === null || row.id > after).slice(0, limit)),
    setFipeValue: (
      _db: unknown,
      userId: string,
      id: string,
      value: { valueCents: number; valueDate: string },
    ) => {
      writes.push({ userId, id, ...value });
      return Promise.resolve(true);
    },
  } as unknown as BelongingsRepository;
  const fipe = {
    priceByCode: (_type: string, code: string) => {
      lookups.push(code);
      return priceOf(code);
    },
  } as unknown as FipeService;
  const db = { db: { transaction: (fn: (tx: unknown) => unknown) => fn({}) } };
  const service = new FipeRefreshService(db as unknown as ServiceDatabase, repository, fipe);
  return { service, writes, lookups };
}

describe("FipeRefreshService", () => {
  it("consulta cada código uma vez e grava o valor do mês com o user_id de cada bem", async () => {
    const { service, writes, lookups } = setup(
      [vehicle("a", "005340-6"), vehicle("b", "005340-6"), vehicle("c", "001004-9")],
      (code) => Promise.resolve(price(code, code === "005340-6" ? 9_234_500 : 4_500_000)),
    );

    await expect(service.refreshAll(NOW)).resolves.toEqual({
      vehicles: 3,
      lookups: 2,
      updated: 3,
      notFound: 0,
      skipped: 0,
    });
    expect(lookups).toEqual(["005340-6", "001004-9"]);
    expect(writes).toContainEqual({
      userId: "user-b",
      id: "b",
      valueCents: 9_234_500,
      valueDate: "2026-11-03",
      fipeReference: "2026-11",
    });
  });

  it("não regrava quando a tabela não mudou", async () => {
    const same = vehicle("a", "005340-6", { valueCents: 9_234_500, fipeReference: "2026-11" });
    const { service, writes } = setup([same], (code) => Promise.resolve(price(code, 9_234_500)));
    await expect(service.refreshAll(NOW)).resolves.toMatchObject({ updated: 0 });
    expect(writes).toEqual([]);
  });

  it("código que a FIPE não tem mais mantém o valor e segue com os outros", async () => {
    const { service, writes } = setup(
      [vehicle("a", "999999-9"), vehicle("b", "005340-6")],
      (code) =>
        code === "999999-9"
          ? Promise.reject(AppException.notFound())
          : Promise.resolve(price(code, 9_234_500)),
    );
    await expect(service.refreshAll(NOW)).resolves.toMatchObject({ notFound: 1, updated: 1 });
    expect(writes.map((write) => write.id)).toEqual(["b"]);
  });

  it("FIPE fora do ar (ou só cópia guardada) para a rodada sem apagar nada", async () => {
    const down = setup([vehicle("a", "005340-6"), vehicle("b", "001004-9")], () =>
      Promise.reject(AppException.upstreamUnavailable()),
    );
    await expect(down.service.refreshAll(NOW)).resolves.toMatchObject({
      lookups: 0,
      updated: 0,
      skipped: 2,
    });
    expect(down.writes).toEqual([]);

    const stale = setup([vehicle("a", "005340-6")], (code) =>
      Promise.resolve(price(code, 1, true)),
    );
    await expect(stale.service.refreshAll(NOW)).resolves.toMatchObject({ skipped: 1 });
    expect(stale.writes).toEqual([]);
  });

  it("erro inesperado sobe (o BullMQ tenta de novo)", async () => {
    const { service } = setup([vehicle("a", "005340-6")], () => Promise.reject(new Error("bug")));
    await expect(service.refreshAll(NOW)).rejects.toThrow("bug");
  });
});
