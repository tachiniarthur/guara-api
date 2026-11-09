import { AppConfig, type Env } from "@/config";
import { HttpTwelveDataClient } from "@/integrations";

/**
 * Contrato com a Twelve Data de verdade (rede), com a chave pública `demo`, que só responde a
 * alguns símbolos (AAPL). Desligado por padrão: roda com `TWELVE_DATA_CONTRACT=1 pnpm
 * test:contract`. Confere que o formato que o client espera ainda é o que a fonte manda.
 */
const enabled = process.env.TWELVE_DATA_CONTRACT === "1";
const run = enabled ? describe : describe.skip;

run("contrato da Twelve Data (rede, chave demo)", () => {
  const client = new HttpTwelveDataClient(
    new AppConfig({
      TWELVE_DATA_BASE_URL: "https://api.twelvedata.com",
      TWELVE_DATA_API_KEY: process.env.TWELVE_DATA_CONTRACT_KEY ?? "demo",
    } as unknown as Env),
    (input, init) => fetch(input, init),
  );

  it("AAPL na Nasdaq: preço em texto decimal, USD e asOf", async () => {
    const quote = await client.getQuote("AAPL", "XNAS");
    expect(quote).not.toBeNull();
    expect(quote!.symbol).toBe("AAPL");
    expect(quote!.currency).toBe("USD");
    expect(quote!.price).toMatch(/^\d+(\.\d+)?$/);
    expect(quote!.asOf).toBeInstanceOf(Date);
  });

  it("busca: AAPL como ação na XNAS", async () => {
    const found = await client.searchSymbol("AAPL");
    expect(found).toContainEqual(
      expect.objectContaining({ symbol: "AAPL", micCode: "XNAS", instrumentType: "stock" }),
    );
  });
});
