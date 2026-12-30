import type { InvestmentSummaryResponse, Position, SpendingSummaryResponse } from "../schemas";
import {
  monthlySpendingCsv,
  monthlySpendingPdf,
  portfolioCsv,
  portfolioPdf,
  statementCsv,
} from "./builders";
import { reais, toCsv } from "./csv";
import { renderPdf } from "./pdf";

const text = (buffer: Buffer) => buffer.toString("utf8");

describe("toCsv", () => {
  it("UTF-8 com BOM, `;`, CRLF, acento intacto e aspas quando precisa", () => {
    const csv = toCsv(
      [
        { header: "Descrição", kind: "text" },
        { header: "Valor (R$)", kind: "value" },
      ],
      [
        ["Padaria São João; centro", "12,50"],
        ['Loja "boa"', null],
      ],
    );
    expect(csv.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(text(csv)).toBe(
      '﻿Descrição;Valor (R$)\r\n"Padaria São João; centro";12,50\r\n"Loja ""boa""";\r\n',
    );
  });

  it("texto com vírgula ou tab vai entre aspas; valor em reais não", () => {
    const columns = [
      { header: "Descrição", kind: "text" as const },
      { header: "Valor", kind: "value" as const },
    ];
    const csv = text(
      toCsv(columns, [
        ["Padaria,=1+1", "12,50"],
        ["Loja\t=2+2", "1,00"],
      ]),
    );
    expect(csv).toContain('"Padaria,=1+1";12,50');
    expect(csv).toContain('"Loja\t=2+2";1,00');
  });

  it("texto que começa como fórmula ganha apóstrofo; valor negativo não", () => {
    const csv = text(
      toCsv(
        [
          { header: "Descrição", kind: "text" },
          { header: "Valor", kind: "value" },
        ],
        [
          ['=HYPERLINK("http://x")', "-12,00"],
          ["+55 11", "1,00"],
          ["@SUM(A1)", "0,00"],
        ],
      ),
    );
    expect(csv).toContain('"\'=HYPERLINK(""http://x"")";-12,00');
    expect(csv).toContain("'+55 11;1,00");
    expect(csv).toContain("'@SUM(A1);0,00");
  });
});

describe("reais", () => {
  it("centavos inteiros com vírgula, sem milhar", () => {
    expect(reais(123_456)).toBe("1234,56");
    expect(reais(-5)).toBe("-0,05");
    expect(reais(0)).toBe("0,00");
  });
});

describe("statementCsv", () => {
  it("saída negativa, entrada positiva, data dd/mm/aaaa e tipo em pt-BR", () => {
    const csv = text(
      statementCsv([
        {
          occurredOn: "2026-10-05",
          description: "UBER *TRIP",
          merchantName: "Uber",
          categoryName: "Transporte",
          accountName: "Cartão Nubank",
          kind: "purchase",
          direction: "debit",
          amountCents: 2_390,
        },
        {
          occurredOn: "2026-10-01",
          description: "SALARIO",
          merchantName: null,
          categoryName: null,
          accountName: "Conta corrente",
          kind: "income",
          direction: "credit",
          amountCents: 850_000,
        },
      ]),
    );
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("﻿Data;Descrição;Estabelecimento;Categoria;Conta;Tipo;Valor (R$)");
    expect(lines[1]).toBe("05/10/2026;UBER *TRIP;Uber;Transporte;Cartão Nubank;Compra;-23,90");
    expect(lines[2]).toBe("01/10/2026;SALARIO;;;Conta corrente;Receita;8500,00");
  });
});

const summary: SpendingSummaryResponse = {
  month: "2026-10",
  hasAccounts: true,
  spentCents: 150_000,
  incomeCents: 850_000,
  balanceCents: 700_000,
  categories: [
    {
      categoryId: "food",
      name: "Alimentação",
      spentCents: 100_000,
      count: 12,
      sharePct: "66.67",
      averageCents: 90_000,
      changePct: "11.11",
      subcategories: [{ categoryId: "groceries", name: "Mercado", spentCents: 60_000 }],
    },
    {
      categoryId: null,
      name: "Sem categoria",
      spentCents: 50_000,
      count: 2,
      sharePct: "33.33",
      averageCents: null,
      changePct: null,
      subcategories: [],
    },
  ],
  topMerchants: [{ merchantKey: "uber", merchantName: "Uber", spentCents: 20_000, count: 8 }],
};

describe("relatório mensal", () => {
  it("CSV com categoria, subcategoria e total", () => {
    const lines = text(monthlySpendingCsv(summary)).split("\r\n");
    expect(lines[1]).toBe("2026-10;Alimentação;;1000,00;66,67;900,00;11,11");
    expect(lines[2]).toBe("2026-10;Alimentação;Mercado;600,00;;;");
    expect(lines[3]).toBe("2026-10;Sem categoria;;500,00;33,33;;");
    expect(lines[4]).toBe("2026-10;Total;;1500,00;100,00;;");
  });

  it("PDF válido com os números formatados", async () => {
    const report = monthlySpendingPdf(summary, new Date("2026-10-23T15:00:00Z"));
    expect(report.highlights[0]).toBe("Gasto no mês: R$ 1.500,00");
    expect(report.sections[0]!.rows[1]).toEqual(["Sem categoria", "R$ 500,00", "33,33%", "—", "—"]);
    const pdf = await renderPdf(report, new Date("2026-10-23T15:00:00Z"));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1_000);
  });

  it("sem banco: PDF diz isso, sem inventar zero", () => {
    const report = monthlySpendingPdf(
      {
        ...summary,
        hasAccounts: false,
        spentCents: null,
        incomeCents: null,
        balanceCents: null,
        categories: [],
        topMerchants: [],
      },
      new Date(),
    );
    expect(report.highlights).toEqual([
      "Nenhum banco conectado: ainda não há gastos para mostrar.",
    ]);
    expect(
      text(monthlySpendingCsv({ ...summary, spentCents: null, categories: [] })).split("\r\n"),
    ).toHaveLength(2);
  });
});

const position = (overrides: Partial<Position>): Position =>
  ({
    id: "p1",
    assetClass: "stocks",
    name: "Petrobras PN",
    symbol: "PETR4",
    quantity: "100.5",
    averagePriceCents: 3_000,
    costCents: 301_500,
    priceCents: 3_500,
    valueCents: 351_750,
    valuedOn: "2026-10-22",
    gainCents: 50_250,
    returnPct: "16.67",
    portfolioPct: "100.00",
    ...overrides,
  }) as Position;

describe("carteira", () => {
  it("CSV com quantidade decimal em vírgula e vazio sem cotação", () => {
    const lines = text(
      portfolioCsv([
        position({}),
        position({
          symbol: null,
          name: "CDB Banco X",
          priceCents: null,
          valueCents: null,
          valuedOn: null,
          gainCents: null,
          returnPct: null,
          portfolioPct: null,
        }),
      ]),
    ).split("\r\n");
    expect(lines[1]).toMatch(
      /;Petrobras PN;PETR4;100,5;30,00;3015,00;35,00;3517,50;22\/10\/2026;502,50;16,67;100,00$/,
    );
    expect(lines[2]).toMatch(/;CDB Banco X;;100,5;30,00;3015,00;;;;;;$/);
  });

  it("PDF com resumo, posições e alocação", async () => {
    const report = portfolioPdf(
      {
        investedCents: 351_750,
        costCents: 301_500,
        gainCents: 50_250,
        returnPct: "16.67",
        unvaluedPositions: 1,
        belongings: { count: 0, valueCents: 0, debtCents: 0, netCents: 0 },
        totalNetWorthCents: 351_750,
      } as InvestmentSummaryResponse,
      [position({})],
      {
        profile: null,
        investedCents: 351_750,
        unvaluedPositions: 0,
        items: [],
      },
      new Date("2026-10-23T15:00:00Z"),
    );
    expect(report.highlights).toContain("Patrimônio total: R$ 3.517,50");
    expect(report.highlights.at(-1)).toMatch(/1 posição\(ões\) sem cotação/);
    expect((await renderPdf(report, new Date())).subarray(0, 5).toString()).toBe("%PDF-");
  });
});
