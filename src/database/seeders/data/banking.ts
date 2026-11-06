import { addDaysToDayKey, addMonthsToDayKey } from "@/shared/dates";
import type { TransactionDirection, TransactionKind } from "@/shared/spending";
import type { Random } from "./random";

/*
 * Bancos fictícios e 12 meses de lançamentos sorteados: salário (com 13º e reajuste), freelas,
 * Pix recebidos, rendimentos, aluguel e condomínio, contas da casa, plano de saúde, mercado,
 * delivery, padaria, transporte, farmácia, assinaturas (uma com aumento), compras (algumas
 * parceladas), casa, lazer, viagens, pets, cuidados pessoais, impostos, tarifas, estornos,
 * transferências entre contas próprias, aplicações, pagamentos de fatura e, nas últimas 2
 * semanas, compras fora do padrão. A categoria do provedor (`providerCategory`) segue os nomes
 * que a categorização entende (`shared/categories/provider-map.ts`).
 */

export type SeedAccountType = "checking" | "savings" | "credit_card";

export interface SeedAccount {
  key: string;
  bank: string;
  type: SeedAccountType;
  name: string;
  maskedNumber: string;
  creditLimitCents: number | null;
}

export interface SeedBank {
  key: string;
  institution: string;
  accounts: SeedAccount[];
}

export interface SeedTransaction {
  providerTransactionId: string;
  account: string;
  occurredOn: string;
  occurredAt: Date | null;
  amountCents: number;
  direction: TransactionDirection;
  kind: TransactionKind;
  description: string;
  merchantName: string | null;
  providerCategory: string | null;
  status: "posted" | "pending";
  installmentNumber: number | null;
  installmentTotal: number | null;
  purchaseTotalCents: number | null;
  purchasedOn: string | null;
}

export interface SeedBanking {
  banks: SeedBank[];
  transactions: SeedTransaction[];
  /** Conta: saldo; cartão: fatura aberta (o que foi comprado depois do último pagamento). */
  balances: Record<string, number>;
  /** Faturas fechadas por cartão: mês (YYYY-MM) e total. */
  bills: Record<string, { month: string; totalCents: number }[]>;
  /** Primeiro dia das "últimas 2 semanas" (o segundo `transactions-synced`). */
  recentFrom: string;
}

const INSTITUTIONS = [
  "Banco Aurora",
  "Banco Horizonte",
  "Banco Litoral",
  "Cooperativa Raiz",
  "Banco Serra Azul",
  "Banco Pioneiro",
];
const EMPLOYERS = [
  "ALVORADA TECNOLOGIA LTDA",
  "IPE ENGENHARIA SA",
  "CEDRO LOGISTICA LTDA",
  "MARE ALTA COMUNICACAO",
  "JACARANDA SAUDE SA",
  "BURITI SISTEMAS LTDA",
];
const PEOPLE = [
  "Marina Souza",
  "Rafael Lima",
  "Camila Rocha",
  "Diego Alves",
  "Larissa Melo",
  "Bruno Dias",
  "Paula Nunes",
];
const CLIENTS = [
  "Estúdio Quintal",
  "Café Aroeira",
  "Clínica Bem Viver",
  "Loja Pé de Serra",
  "Agência Ponte",
];

const GROCERIES = [
  "SUPERMERCADO BOM PRECO",
  "SUPERMERCADO VIZINHO",
  "MERCADO DA ESQUINA",
  "HORTIFRUTI VERDE VIDA",
  "ATACADAO DO POVO",
];
const RESTAURANTS = [
  "RESTAURANTE SABOR CASEIRO",
  "IFOOD *PIZZARIA FORNO",
  "IFOOD *SUSHI KAZU",
  "LANCHONETE DO ZE",
  "RESTAURANTE TERRA MAR",
  "IFOOD *BURGER LAB",
  "RESTAURANTE MANDACARU",
];
const BAKERIES = ["PADARIA TRIGO DOURADO", "PADARIA PAO QUENTE", "CAFETERIA GRAO NOBRE"];
const FUEL = ["POSTO ESTRELA", "POSTO RODOVIA", "POSTO CENTRAL"];
const PHARMACIES = ["DROGARIA SAO BENTO", "FARMACIA POPULAR VIDA", "DROGARIA NOVA ERA"];
const SHOPS = [
  "MERCADO LIVRE*LOJA OFICIAL",
  "AMAZON BR",
  "SHOPEE*CASA E CIA",
  "LOJAS RENNER",
  "RIACHUELO",
];
const HOME = ["LEROY MERLIN", "TOK STOK", "TELHANORTE"];
const LEISURE = [
  "CINEMA ESTACAO",
  "INGRESSO SHOW AO VIVO",
  "TEATRO MUNICIPAL",
  "BAR DO PORTO",
  "BAR SAMBA DE RODA",
];
const PETS = ["PETSHOP AMIGO FIEL", "COBASI", "VETERINARIO PATAS"];
const CARE = ["BARBEARIA NAVALHA", "SALAO BELEZA PURA", "MANICURE STUDIO"];
const SUBSCRIPTIONS: { name: string; price: [number, number]; category: string }[] = [
  { name: "NETFLIX.COM", price: [39.9, 59.9], category: "assinaturas" },
  { name: "SPOTIFY", price: [21.9, 34.9], category: "assinaturas" },
  { name: "DISNEY PLUS", price: [33.9, 43.9], category: "assinaturas" },
  { name: "GLOBOPLAY", price: [22.9, 39.9], category: "assinaturas" },
  { name: "DEEZER PREMIUM", price: [19.9, 26.9], category: "assinaturas" },
  { name: "HBO MAX", price: [29.9, 39.9], category: "assinaturas" },
  { name: "PRIME VIDEO", price: [14.9, 19.9], category: "assinaturas" },
  { name: "YOUTUBE PREMIUM", price: [24.9, 34.9], category: "assinaturas" },
  { name: "NUVEM ARMAZENA 200GB", price: [9.9, 14.9], category: "assinaturas" },
  { name: "ACADEMIA FORCA TOTAL", price: [99.9, 159.9], category: "saude" },
  { name: "CLUBE DO LIVRO MENSAL", price: [49.9, 69.9], category: "educacao" },
];
const BIG_PURCHASES: {
  name: string;
  price: [number, number];
  installments: number;
  category: string;
}[] = [
  {
    name: "MAGAZINE LUIZA *SMART TV",
    price: [2800, 4200],
    installments: 10,
    category: "eletronicos",
  },
  { name: "KABUM *NOTEBOOK", price: [4200, 6800], installments: 12, category: "eletronicos" },
  { name: "FAST SHOP *GELADEIRA", price: [3200, 5200], installments: 10, category: "casa" },
  { name: "TOK STOK *SOFA", price: [2600, 4800], installments: 6, category: "casa" },
];
const TRIPS = [
  { airline: "LATAM AIRLINES", stay: "BOOKING.COM HOTEL" },
  { airline: "AZUL LINHAS AEREAS", stay: "AIRBNB * HOSPEDAGEM" },
  { airline: "GOL LINHAS AEREAS", stay: "HOTEL POUSADA MAR AZUL" },
];

const digits = (random: Random) => String(random.int(1000, 9999));
const pad = (n: number) => String(n).padStart(2, "0");
const at = (day: string, hour: number, minute: number) =>
  new Date(`${day}T${pad(hour)}:${pad(minute)}:00-03:00`);
const lastDayOf = (month: string) =>
  Number(addDaysToDayKey(addMonthsToDayKey(`${month}-01`, 1), -1).slice(8));
const dayIn = (month: string, day: number) => `${month}-${pad(Math.min(day, lastDayOf(month)))}`;

export function generateBanking(today: string, random: Random): SeedBanking {
  const [first, second] = random.sample(INSTITUTIONS, 2) as [string, string];
  const banks: SeedBank[] = [
    {
      key: "a",
      institution: first,
      accounts: [
        {
          key: "a-checking",
          bank: first,
          type: "checking",
          name: "Conta corrente",
          maskedNumber: `•••• ${digits(random)}`,
          creditLimitCents: null,
        },
        {
          key: "a-savings",
          bank: first,
          type: "savings",
          name: "Poupança",
          maskedNumber: `•••• ${digits(random)}`,
          creditLimitCents: null,
        },
        {
          key: "a-card",
          bank: first,
          type: "credit_card",
          name: "Cartão Platinum",
          maskedNumber: `•••• ${digits(random)}`,
          creditLimitCents: random.int(12, 30) * 100_000,
        },
      ],
    },
    {
      key: "b",
      institution: second,
      accounts: [
        {
          key: "b-checking",
          bank: second,
          type: "checking",
          name: "Conta digital",
          maskedNumber: `•••• ${digits(random)}`,
          creditLimitCents: null,
        },
        {
          key: "b-card",
          bank: second,
          type: "credit_card",
          name: "Cartão Gold",
          maskedNumber: `•••• ${digits(random)}`,
          creditLimitCents: random.int(5, 15) * 100_000,
        },
      ],
    },
  ];

  const out: SeedTransaction[] = [];
  let seq = 0;
  const add = (
    account: string,
    occurredOn: string,
    amountCents: number,
    direction: TransactionDirection,
    kind: TransactionKind,
    description: string,
    providerCategory: string | null,
    extra: Partial<SeedTransaction> & { time?: [number, number] } = {},
  ) => {
    if (occurredOn > today || amountCents <= 0) return;
    const { time, ...rest } = extra;
    out.push({
      providerTransactionId: `seed-${String(++seq).padStart(5, "0")}`,
      account,
      occurredOn,
      occurredAt: time ? at(occurredOn, time[0], time[1]) : null,
      amountCents,
      direction,
      kind,
      description,
      merchantName: null,
      providerCategory,
      status: "posted",
      installmentNumber: null,
      installmentTotal: null,
      purchaseTotalCents: null,
      purchasedOn: null,
      ...rest,
    });
  };
  const time = (from: number, to: number): [number, number] => [
    random.int(from, to),
    random.int(0, 59),
  ];
  const card = () => (random.chance(0.7) ? "a-card" : "b-card");
  const merchant = (description: string) =>
    description
      .replace(/^(IFOOD|MERCADO LIVRE|SHOPEE|MAGAZINE LUIZA|KABUM|FAST SHOP|TOK STOK) ?\*/, "")
      .replace(/\s*\*.*$/, "")
      .trim()
      .toLowerCase()
      .replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  const purchase = (
    account: string,
    day: string,
    cents: number,
    description: string,
    category: string,
    hours: [number, number],
  ) =>
    add(account, day, cents, "debit", "purchase", description, category, {
      merchantName: merchant(description),
      time: time(hours[0], hours[1]),
    });

  const start = `${addMonthsToDayKey(today, -11).slice(0, 7)}`;
  const months: string[] = [];
  for (let m = 0; m < 12; m += 1) months.push(addMonthsToDayKey(`${start}-01`, m).slice(0, 7));

  const employer = random.pick(EMPLOYERS);
  let salary = random.reais(7_500, 16_000);
  const rent = random.reais(1_900, 4_200);
  const condo = random.reais(420, 950);
  const health = random.reais(380, 1_100);
  const subscriptions = random.sample(SUBSCRIPTIONS, random.int(6, 8)).map((s) => ({
    ...s,
    cents: random.reais(s.price[0], s.price[1]),
    day: random.int(1, 27),
    account: card(),
  }));
  const raised = random.pick(subscriptions);
  const raiseFrom = months[months.length - 3]!;
  const tripMonths = random.sample(months.slice(1, -1), 2);
  const bigPurchases = random.sample(BIG_PURCHASES, 2).map((p, i) => ({
    ...p,
    total: random.reais(p.price[0], p.price[1]),
    month: months[i === 0 ? random.int(0, 3) : random.int(5, 8)]!,
    day: random.int(3, 25),
  }));
  const freelaMonths = new Set(random.sample(months, random.int(4, 7)));
  const iptuMonths = new Set(
    months.filter((m) => Number(m.slice(5)) >= 2 && Number(m.slice(5)) <= 11),
  );

  months.forEach((month, index) => {
    const monthNumber = Number(month.slice(5));
    // Reajuste no 7º mês.
    if (index === 6) salary = Math.round(salary * (1 + random.int(4, 9) / 100));

    // --- Entradas ---------------------------------------------------------------------------
    add(
      "a-checking",
      dayIn(month, 5),
      salary,
      "credit",
      "income",
      `PAGTO SALARIO ${employer}`,
      "salario",
      { merchantName: merchant(employer), time: [7, 30] },
    );
    if (monthNumber === 11)
      add(
        "a-checking",
        dayIn(month, 28),
        Math.round(salary / 2),
        "credit",
        "income",
        `1A PARCELA 13 SALARIO ${employer}`,
        "salario",
        { time: [8, 0] },
      );
    if (monthNumber === 12)
      add(
        "a-checking",
        dayIn(month, 18),
        Math.round(salary / 2),
        "credit",
        "income",
        `2A PARCELA 13 SALARIO ${employer}`,
        "salario",
        { time: [8, 0] },
      );
    if (freelaMonths.has(month)) {
      const client = random.pick(CLIENTS);
      add(
        "b-checking",
        dayIn(month, random.int(8, 25)),
        random.reais(800, 4_800),
        "credit",
        "income",
        `PIX RECEBIDO ${client.toUpperCase()}`,
        "renda",
        { merchantName: client, time: time(9, 19) },
      );
    }
    for (let i = 0, n = random.int(0, 3); i < n; i += 1) {
      const person = random.pick(PEOPLE);
      add(
        "b-checking",
        dayIn(month, random.int(1, 28)),
        random.reais(25, 320),
        "credit",
        "income",
        `PIX RECEBIDO ${person.toUpperCase()}`,
        "renda",
        { merchantName: person, time: time(8, 23) },
      );
    }
    add(
      "a-savings",
      dayIn(month, 1),
      random.reais(18, 140),
      "credit",
      "income",
      "RENDIMENTO POUPANCA",
      "renda",
      { time: [6, 0] },
    );

    // --- Moradia, contas e saúde (conta corrente) -------------------------------------------
    add(
      "a-checking",
      dayIn(month, 10),
      rent,
      "debit",
      "purchase",
      "ALUGUEL APTO IMOBILIARIA CASA BOA",
      "moradia",
      { merchantName: "Imobiliária Casa Boa", time: [9, 12] },
    );
    add(
      "a-checking",
      dayIn(month, 10),
      condo + random.reais(-30, 60),
      "debit",
      "purchase",
      "CONDOMINIO EDIF JARDINS",
      "moradia",
      { merchantName: "Condomínio Edifício Jardins", time: [9, 15] },
    );
    const summer = [12, 1, 2, 3].includes(monthNumber);
    add(
      "a-checking",
      dayIn(month, 15),
      random.reais(summer ? 210 : 130, summer ? 420 : 260),
      "debit",
      "purchase",
      "CONTA DE LUZ ENERGIA SUL",
      "contas e servicos",
      { merchantName: "Energia Sul", time: [10, 4] },
    );
    add(
      "a-checking",
      dayIn(month, 16),
      random.reais(70, 160),
      "debit",
      "purchase",
      "CONTA DE AGUA SANEAR",
      "contas e servicos",
      { merchantName: "Sanear", time: [10, 6] },
    );
    add(
      "b-checking",
      dayIn(month, 20),
      random.reais(99.9, 149.9),
      "debit",
      "purchase",
      "INTERNET FIBRA VELOZ",
      "contas e servicos",
      { merchantName: "Fibra Veloz", time: [11, 0] },
    );
    add(
      "b-checking",
      dayIn(month, 22),
      random.reais(49.9, 89.9),
      "debit",
      "purchase",
      "TELEFONIA CELULAR PLANO",
      "contas e servicos",
      { merchantName: "Telefonia Celular", time: [11, 2] },
    );
    add(
      "a-checking",
      dayIn(month, 8),
      health,
      "debit",
      "purchase",
      "PLANO DE SAUDE VIDA PLENA",
      "saude",
      { merchantName: "Vida Plena", time: [8, 40] },
    );
    add(
      "a-checking",
      dayIn(month, 2),
      random.reais(19.9, 44.9),
      "debit",
      "fee",
      "TARIFA PACOTE SERVICOS",
      "tarifas bancarias",
      { time: [6, 10] },
    );
    if (iptuMonths.has(month))
      add(
        "a-checking",
        dayIn(month, 12),
        random.reais(120, 260),
        "debit",
        "purchase",
        "IPTU PARCELA PREFEITURA",
        "impostos",
        { time: [9, 30] },
      );
    if (monthNumber === 1)
      add(
        "a-checking",
        dayIn(month, 20),
        random.reais(1_400, 3_200),
        "debit",
        "purchase",
        "IPVA COTA UNICA",
        "impostos",
        { time: [9, 30] },
      );

    // --- Dia a dia (cartões) ----------------------------------------------------------------
    for (let i = 0, n = random.int(3, 6); i < n; i += 1)
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(90, 780),
        random.pick(GROCERIES),
        "supermercado",
        [8, 21],
      );
    for (let i = 0, n = random.int(6, 16); i < n; i += 1)
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(28, 190),
        random.pick(RESTAURANTS),
        "restaurantes",
        [11, 23],
      );
    for (let i = 0, n = random.int(5, 12); i < n; i += 1)
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(7, 48),
        random.pick(BAKERIES),
        "alimentacao",
        [6, 10],
      );
    for (let i = 0, n = random.int(4, 14); i < n; i += 1)
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(14, 72),
        "UBER *TRIP",
        "transporte",
        [7, 23],
      );
    for (let i = 0, n = random.int(2, 4); i < n; i += 1)
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(150, 390),
        random.pick(FUEL),
        "transporte",
        [7, 20],
      );
    for (let i = 0, n = random.int(1, 4); i < n; i += 1)
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(12, 48),
        "ESTACIONAMENTO SHOPPING",
        "transporte",
        [10, 22],
      );
    for (let i = 0, n = random.int(1, 4); i < n; i += 1)
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(22, 240),
        random.pick(PHARMACIES),
        "saude",
        [9, 21],
      );
    if (random.chance(0.35))
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(180, 480),
        "CLINICA SORRISO ODONTO",
        "saude",
        [9, 18],
      );
    for (let i = 0, n = random.int(1, 5); i < n; i += 1)
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(39, 520),
        random.pick(SHOPS),
        "compras",
        [9, 23],
      );
    if (random.chance(0.4))
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(80, 1_200),
        random.pick(HOME),
        "casa",
        [9, 20],
      );
    for (let i = 0, n = random.int(1, 4); i < n; i += 1)
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(28, 260),
        random.pick(LEISURE),
        "lazer",
        [18, 23],
      );
    if (random.chance(0.75))
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(60, 280),
        random.pick(PETS),
        "pets",
        [9, 19],
      );
    if (random.chance(0.8))
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(45, 190),
        random.pick(CARE),
        "cuidados pessoais",
        [9, 20],
      );
    if (random.chance(0.3))
      purchase(
        card(),
        dayIn(month, random.int(1, 28)),
        random.reais(49, 240),
        "LIVRARIA LER MAIS",
        "educacao",
        [10, 21],
      );

    for (const sub of subscriptions) {
      const cents = sub === raised && month >= raiseFrom ? Math.round(sub.cents * 1.18) : sub.cents;
      add(sub.account, dayIn(month, sub.day), cents, "debit", "purchase", sub.name, sub.category, {
        merchantName: merchant(sub.name),
        time: [3, random.int(0, 59)],
      });
    }

    if (tripMonths.includes(month)) {
      const trip = random.pick(TRIPS);
      const day = random.int(3, 20);
      purchase(
        "a-card",
        dayIn(month, day),
        random.reais(900, 2_600),
        trip.airline,
        "viagem",
        [10, 22],
      );
      purchase(
        "a-card",
        dayIn(month, day + 1),
        random.reais(600, 2_400),
        trip.stay,
        "viagem",
        [10, 22],
      );
      for (let i = 0; i < 4; i += 1)
        purchase(
          "a-card",
          dayIn(month, day + 5 + i),
          random.reais(45, 260),
          random.pick(RESTAURANTS),
          "restaurantes",
          [12, 22],
        );
    }

    // --- Movimentação entre contas próprias e aplicações -------------------------------------
    const saved = random.reais(300, 1_500);
    add(
      "a-checking",
      dayIn(month, 6),
      saved,
      "debit",
      "transfer_own",
      "TRANSF PARA POUPANCA",
      "transferencias",
      { time: [9, 0] },
    );
    add(
      "a-savings",
      dayIn(month, 6),
      saved,
      "credit",
      "transfer_own",
      "TRANSF DA CONTA CORRENTE",
      "transferencias",
      { time: [9, 0] },
    );
    if (random.chance(0.6)) {
      add(
        "a-checking",
        dayIn(month, 7),
        random.reais(500, 3_000),
        "debit",
        "transfer_own",
        "APLICACAO INVESTIMENTOS",
        "investimentos",
        { time: [10, 30] },
      );
    }
    if (random.chance(0.5)) {
      const moved = random.reais(400, 2_000);
      add(
        "b-checking",
        dayIn(month, 21),
        moved,
        "debit",
        "transfer_own",
        `TRANSF PARA ${first.toUpperCase()}`,
        "transferencias",
        { time: [14, 0] },
      );
      add(
        "a-checking",
        dayIn(month, 21),
        moved,
        "credit",
        "transfer_own",
        `TRANSF DE ${second.toUpperCase()}`,
        "transferencias",
        { time: [14, 0] },
      );
    }
  });

  // Compras parceladas no cartão: uma parcela por mês desde o mês da compra.
  for (const big of bigPurchases) {
    const parts = splitCents(big.total, big.installments);
    parts.forEach((cents, i) => {
      const day = addMonthsToDayKey(dayIn(big.month, big.day), i);
      add("a-card", day, cents, "debit", "purchase", big.name, big.category, {
        merchantName: merchant(big.name),
        time: [random.int(10, 21), random.int(0, 59)],
        installmentNumber: i + 1,
        installmentTotal: big.installments,
        purchaseTotalCents: big.total,
        purchasedOn: dayIn(big.month, big.day),
      });
    });
  }

  // Estornos de algumas compras.
  const refundable = out.filter(
    (t) => t.kind === "purchase" && t.account.endsWith("card") && t.amountCents > 5_000,
  );
  for (const original of random.sample(refundable, random.int(2, 4))) {
    add(
      original.account,
      addDaysToDayKey(original.occurredOn, random.int(2, 9)),
      original.amountCents,
      "credit",
      "refund",
      `ESTORNO ${original.description}`,
      original.providerCategory,
      { merchantName: original.merchantName, time: time(9, 18) },
    );
  }

  // Últimas 2 semanas: compras fora do padrão (valor, madrugada, categoria nova) e pendentes.
  const recentFrom = addDaysToDayKey(today, -13);
  purchase(
    "a-card",
    addDaysToDayKey(today, -random.int(1, 6)),
    random.reais(1_600, 2_900),
    "LOJA ONLINE ELETRO TOP",
    "eletronicos",
    [2, 3],
  );
  purchase(
    "b-card",
    addDaysToDayKey(today, -random.int(1, 8)),
    random.reais(70, 160),
    random.pick(RESTAURANTS),
    "restaurantes",
    [3, 4],
  );
  purchase(
    "a-card",
    addDaysToDayKey(today, -random.int(2, 10)),
    random.reais(380, 950),
    "JOALHERIA BRILHO ETERNO",
    "compras",
    [15, 18],
  );
  const lunch = random.pick(RESTAURANTS);
  add("a-card", today, random.reais(30, 160), "debit", "purchase", lunch, "restaurantes", {
    status: "pending",
    merchantName: merchant(lunch),
    time: [12, 40],
  });
  add("b-card", today, random.reais(14, 60), "debit", "purchase", "UBER *TRIP", "transporte", {
    status: "pending",
    merchantName: merchant("UBER *TRIP"),
    time: [8, 20],
  });

  // Pagamento das faturas: no dia 12, o que o cartão gastou no mês anterior.
  const bills: SeedBanking["bills"] = {};
  for (const bank of banks) {
    for (const account of bank.accounts.filter((a) => a.type === "credit_card")) {
      bills[account.key] = [];
      for (const month of months.slice(0, -1)) {
        const total = out
          .filter(
            (t) =>
              t.account === account.key &&
              t.occurredOn.startsWith(month) &&
              t.kind !== "card_bill_payment" &&
              t.status === "posted",
          )
          .reduce((sum, t) => sum + (t.direction === "debit" ? t.amountCents : -t.amountCents), 0);
        if (total <= 0) continue;
        bills[account.key]!.push({ month, totalCents: total });
        const payDay = addMonthsToDayKey(`${month}-12`, 1);
        const checking = `${bank.key}-checking`;
        add(
          checking,
          payDay,
          total,
          "debit",
          "card_bill_payment",
          `PAGAMENTO FATURA ${account.name.toUpperCase()}`,
          "transferencias",
          { time: [9, 45] },
        );
        add(
          account.key,
          payDay,
          total,
          "credit",
          "card_bill_payment",
          "PAGAMENTO RECEBIDO",
          "transferencias",
          { time: [9, 45] },
        );
      }
    }
  }

  // Saldos: as contas começam com o bastante para nunca ficar negativas.
  const balances: Record<string, number> = {};
  for (const bank of banks) {
    for (const account of bank.accounts) {
      const flow = out
        .filter((t) => t.account === account.key && t.status === "posted")
        .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
      if (account.type === "credit_card") {
        const currentMonth = today.slice(0, 7);
        balances[account.key] = flow
          .filter((t) => t.occurredOn.startsWith(currentMonth) && t.kind !== "card_bill_payment")
          .reduce((sum, t) => sum + (t.direction === "debit" ? t.amountCents : -t.amountCents), 0);
        continue;
      }
      let running = 0;
      let lowest = 0;
      for (const t of flow) {
        running += t.direction === "credit" ? t.amountCents : -t.amountCents;
        lowest = Math.min(lowest, running);
      }
      const opening =
        -lowest +
        random.reais(
          account.type === "savings" ? 6_000 : 1_500,
          account.type === "savings" ? 28_000 : 9_000,
        );
      balances[account.key] = opening + running;
    }
  }

  out.sort(
    (a, b) =>
      a.occurredOn.localeCompare(b.occurredOn) ||
      a.providerTransactionId.localeCompare(b.providerTransactionId),
  );
  return { banks, transactions: out, balances, bills, recentFrom };
}

/** Divide um total em parcelas inteiras que somam exatamente o total. */
function splitCents(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  return Array.from({ length: parts }, (_, i) => (i < total - base * parts ? base + 1 : base));
}
