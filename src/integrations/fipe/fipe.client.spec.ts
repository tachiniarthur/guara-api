import { AppConfig, type Env } from "@/config";
import { fixture, jsonResponse } from "../../../test/fixtures";
import type { FetchFn } from "../http";
import { HttpFipeClient, parseFipePriceCents, parseFipeReferenceMonth } from "./fipe.client";

describe("parseFipeReferenceMonth", () => {
  it("converte o mês por extenso em YYYY-MM", () => {
    expect(parseFipeReferenceMonth("outubro de 2026")).toBe("2026-10");
    expect(parseFipeReferenceMonth(" Março de 2025 ")).toBe("2025-03");
    expect(parseFipeReferenceMonth("marco de 2025")).toBe("2025-03");
  });

  it("devolve null fora do formato", () => {
    expect(parseFipeReferenceMonth("2026-10")).toBeNull();
    expect(parseFipeReferenceMonth("brumário de 2026")).toBeNull();
    expect(parseFipeReferenceMonth("")).toBeNull();
  });
});

describe("parseFipePriceCents", () => {
  it("lê o preço em reais sem float", () => {
    expect(parseFipePriceCents("R$ 92.345,00")).toBe(9_234_500);
    expect(parseFipePriceCents("R$ 1.234.567,89")).toBe(123_456_789);
    expect(parseFipePriceCents("R$ 999,90")).toBe(99_990);
  });

  it("devolve null para texto que não é valor", () => {
    expect(parseFipePriceCents("")).toBeNull();
    expect(parseFipePriceCents("R$ -")).toBeNull();
    expect(parseFipePriceCents("R$ -10,00")).toBeNull();
  });
});

describe("HttpFipeClient", () => {
  const env = (token?: string) =>
    ({ FIPE_BASE_URL: "https://fipe.test/api/v2/", FIPE_TOKEN: token }) as unknown as Env;

  function recording(body: unknown, status = 200) {
    const calls: Array<{ url: URL; headers: Record<string, string> }> = [];
    const fetchFn: FetchFn = (input, init) => {
      calls.push({ url: new URL(input), headers: (init?.headers ?? {}) as Record<string, string> });
      return Promise.resolve(jsonResponse(body, status));
    };
    return { calls, fetchFn };
  }

  it("lista marcas, modelos e anos nos caminhos da v2, com o token no header", async () => {
    const fake = recording(fixture("fipe/brands-cars.json"));
    const client = new HttpFipeClient(new AppConfig(env("tok")), fake.fetchFn);

    await expect(client.listBrands("cars")).resolves.toContainEqual({
      code: "59",
      name: "VW - VolksWagen",
    });
    await client.listModels("cars", "59");
    await client.listYears("motorcycles", "59", "5940");

    expect(fake.calls.map((call) => call.url.pathname)).toEqual([
      "/api/v2/cars/brands",
      "/api/v2/cars/brands/59/models",
      "/api/v2/motorcycles/brands/59/models/5940/years",
    ]);
    expect(fake.calls[0]!.headers["X-Subscription-Token"]).toBe("tok");
  });

  it("sem token não manda o header", async () => {
    const fake = recording([]);
    await new HttpFipeClient(new AppConfig(env()), fake.fetchFn).listBrands("trucks");
    expect(fake.calls[0]!.headers).not.toHaveProperty("X-Subscription-Token");
  });

  it("descarta itens fora do formato na lista", async () => {
    const fake = recording([{ code: "1", name: " Fiat " }, { code: 2, name: "x" }, null]);
    const client = new HttpFipeClient(new AppConfig(env()), fake.fetchFn);
    await expect(client.listBrands("cars")).resolves.toEqual([{ code: "1", name: "Fiat" }]);
  });

  it("preço por marca/modelo/ano e por código FIPE, em centavos e mês YYYY-MM", async () => {
    const fake = recording(fixture("fipe/price-amarok-2014.json"));
    const client = new HttpFipeClient(new AppConfig(env()), fake.fetchFn);
    const expected = {
      fipeCode: "005340-6",
      priceCents: 9_234_500,
      referenceMonth: "2026-10",
      brand: "VW - VolksWagen",
      model: "AMAROK High.CD 2.0 16V TDI 4x4 Dies. Aut",
      modelYear: 2014,
      fuel: "Diesel",
    };

    await expect(client.getPrice("cars", "59", "5940", "2014-3")).resolves.toEqual(expected);
    await expect(client.getPriceByCode("cars", "005340-6", "2014-3")).resolves.toEqual(expected);
    expect(fake.calls.map((call) => call.url.pathname)).toEqual([
      "/api/v2/cars/brands/59/models/5940/years/2014-3",
      "/api/v2/cars/005340-6/years/2014-3",
    ]);
  });

  it("codifica os códigos vindos do usuário no caminho", async () => {
    const fake = recording(fixture("fipe/price-amarok-2014.json"));
    const client = new HttpFipeClient(new AppConfig(env()), fake.fetchFn);
    await client.getPriceByCode("cars", "../brands", "2014-3");
    expect(fake.calls[0]!.url.pathname).toBe("/api/v2/cars/..%2Fbrands/years/2014-3");
  });

  it("classifica os erros: 404, 429 e resposta fora do formato", async () => {
    const notFound = new HttpFipeClient(new AppConfig(env()), recording({}, 404).fetchFn);
    await expect(notFound.getPriceByCode("cars", "000000-0", "2014-3")).rejects.toMatchObject({
      service: "fipe",
      kind: "not_found",
    });

    const limited = new HttpFipeClient(new AppConfig(env()), recording({}, 429).fetchFn);
    await expect(limited.listBrands("cars")).rejects.toMatchObject({ kind: "rate_limited" });

    const odd = new HttpFipeClient(
      new AppConfig(env()),
      recording({ price: "consulte", referenceMonth: "outubro de 2026" }).fetchFn,
    );
    await expect(odd.getPriceByCode("cars", "005340-6", "2014-3")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });
});
