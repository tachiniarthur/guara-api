import { AppConfig, type Env } from "@/config";
import { fixture, jsonResponse } from "../../../test/fixtures";
import type { FetchFn } from "../http";
import { HttpBcbSgsClient, SGS_SERIES, splitSgsRange } from "./bcb-sgs.client";

describe("splitSgsRange", () => {
  it("mantém intervalos de até 10 anos numa janela só", () => {
    expect(splitSgsRange("2026-01-01", "2026-10-20")).toEqual([["2026-01-01", "2026-10-20"]]);
  });

  it("divide intervalos maiores em janelas de 10 anos", () => {
    expect(splitSgsRange("2005-03-10", "2026-10-20")).toEqual([
      ["2005-03-10", "2015-03-09"],
      ["2015-03-10", "2025-03-09"],
      ["2025-03-10", "2026-10-20"],
    ]);
  });
});

describe("HttpBcbSgsClient", () => {
  const env = { BCB_SGS_BASE_URL: "https://bcb.test/dados/serie" } as unknown as Env;

  it("pede a série com datas em dd/MM/aaaa e devolve YYYY-MM-DD", async () => {
    const urls: URL[] = [];
    const fetchFn: FetchFn = (input) => {
      urls.push(new URL(input));
      return Promise.resolve(jsonResponse(fixture("bcb/sgs-12-cdi.json")));
    };
    const client = new HttpBcbSgsClient(new AppConfig(env), fetchFn);
    const points = await client.getSeries(SGS_SERIES.CDI_DAILY, "2026-10-14", "2026-10-20");

    expect(urls[0]!.pathname).toBe("/dados/serie/bcdata.sgs.12/dados");
    expect(Object.fromEntries(urls[0]!.searchParams)).toEqual({
      formato: "json",
      dataInicial: "14/10/2026",
      dataFinal: "20/10/2026",
    });
    expect(points[0]).toEqual({ date: "2026-10-14", value: "0.050788" });
    expect(points.map((point) => point.date)).toEqual([
      "2026-10-14",
      "2026-10-15",
      "2026-10-16",
      "2026-10-19",
    ]);
  });

  it("404 (sem valores no intervalo) vira lista vazia; 5xx propaga", async () => {
    const notFound = new HttpBcbSgsClient(new AppConfig(env), () =>
      Promise.resolve(jsonResponse({ erro: "sem dados" }, 404)),
    );
    await expect(notFound.getSeries(12, "2026-10-17", "2026-10-18")).resolves.toEqual([]);

    const down = new HttpBcbSgsClient(new AppConfig(env), () =>
      Promise.resolve(jsonResponse({}, 503)),
    );
    await expect(down.getSeries(12, "2026-10-17", "2026-10-18")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });
});
