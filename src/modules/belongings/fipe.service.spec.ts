import { ErrorCode } from "@/common/errors";
import type { CacheService } from "@/infra/cache";
import { type FipeClient, type FipePrice, UpstreamError } from "@/integrations";
import { FipeCache } from "./fipe-cache";
import { FIPE_CATALOG_TTL_SECONDS, FIPE_PRICE_TTL_SECONDS, FipeService } from "./fipe.service";

const PRICE: FipePrice = {
  fipeCode: "005340-6",
  priceCents: 9_234_500,
  referenceMonth: "2026-10",
  brand: "VW - VolksWagen",
  model: "AMAROK High.CD 2.0 16V TDI 4x4 Dies. Aut",
  modelYear: 2014,
  fuel: "Diesel",
};

/** Cache em memória com o TTL de cada chave anotado. */
function memoryCache() {
  const store = new Map<string, { value: unknown; ttl: number }>();
  const cache = {
    get: (key: string) => Promise.resolve(store.get(key)?.value ?? null),
    set: (key: string, value: unknown, ttl: number) => {
      store.set(key, { value: JSON.parse(JSON.stringify(value)) as unknown, ttl });
      return Promise.resolve();
    },
  };
  return { store, fipeCache: new FipeCache(cache as unknown as CacheService) };
}

function fakeClient(overrides: Partial<FipeClient> = {}) {
  const calls: string[] = [];
  const client = {
    listBrands: (type: string) => {
      calls.push(`brands:${type}`);
      return Promise.resolve([{ code: "59", name: "VW - VolksWagen" }]);
    },
    listModels: () => Promise.resolve([]),
    listYears: () => Promise.resolve([{ code: "2014-3", name: "2014 Diesel" }]),
    getPrice: () => Promise.resolve(PRICE),
    getPriceByCode: (type: string, code: string, year: string) => {
      calls.push(`price:${type}:${code}:${year}`);
      return Promise.resolve(PRICE);
    },
    ...overrides,
  };
  return { client, calls };
}

describe("FipeService", () => {
  it("guarda marcas por 30 dias e não chama a FIPE de novo", async () => {
    const { store, fipeCache } = memoryCache();
    const { client, calls } = fakeClient();
    const service = new FipeService(client, fipeCache);

    await expect(service.brands("cars")).resolves.toEqual({
      data: [{ code: "59", name: "VW - VolksWagen" }],
      stale: false,
    });
    await service.brands("cars");

    expect(calls).toEqual(["brands:cars"]);
    expect(store.get("fipe:brands:cars")?.ttl).toBe(FIPE_CATALOG_TTL_SECONDS);
  });

  it("preço por código vem com tipo e ano, guardado por um dia", async () => {
    const { store, fipeCache } = memoryCache();
    const service = new FipeService(fakeClient().client, fipeCache);

    await expect(service.priceByCode("cars", "005340-6", "2014-3")).resolves.toEqual({
      ...PRICE,
      vehicleType: "cars",
      yearCode: "2014-3",
      stale: false,
    });
    expect(store.get("fipe:price-code:cars:005340-6:2014-3")?.ttl).toBe(FIPE_PRICE_TTL_SECONDS);
  });

  it("código que a FIPE não tem vira 404", async () => {
    const { fipeCache } = memoryCache();
    const { client } = fakeClient({
      getPriceByCode: () => Promise.reject(new UpstreamError("fipe", "not_found", 404, "HTTP 404")),
    });
    await expect(
      new FipeService(client, fipeCache).priceByCode("cars", "000000-0", "2014-3"),
    ).rejects.toMatchObject({ code: ErrorCode.NOT_FOUND });
  });

  it("FIPE fora do ar: serve a cópia guardada como stale; sem cópia, 503", async () => {
    const { store, fipeCache } = memoryCache();
    const down = fakeClient({
      listBrands: () => Promise.reject(new UpstreamError("fipe", "unavailable", 503, "HTTP 503")),
    }).client;

    await expect(new FipeService(down, fipeCache).brands("cars")).rejects.toMatchObject({
      code: ErrorCode.UPSTREAM_UNAVAILABLE,
    });

    // Uma consulta boa deixa a cópia; o dado novo expira e a FIPE cai.
    await new FipeService(fakeClient().client, fipeCache).brands("cars");
    store.delete("fipe:brands:cars");
    await expect(new FipeService(down, fipeCache).brands("cars")).resolves.toMatchObject({
      stale: true,
    });
  });

  it("limite diário estourado sem cópia também vira 503", async () => {
    const { fipeCache } = memoryCache();
    const { client } = fakeClient({
      getPriceByCode: () =>
        Promise.reject(new UpstreamError("fipe", "rate_limited", 429, "HTTP 429")),
    });
    await expect(
      new FipeService(client, fipeCache).priceByCode("cars", "005340-6", "2014-3"),
    ).rejects.toMatchObject({ code: ErrorCode.UPSTREAM_UNAVAILABLE });
  });
});
