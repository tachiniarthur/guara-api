/* Nomes inventados e faixas de preço dos lançamentos sorteados. */

export const INSTITUTIONS = [
  "Banco Aurora",
  "Banco Horizonte",
  "Banco Litoral",
  "Cooperativa Raiz",
  "Banco Serra Azul",
  "Banco Pioneiro",
];
export const EMPLOYERS = [
  "ALVORADA TECNOLOGIA LTDA",
  "IPE ENGENHARIA SA",
  "CEDRO LOGISTICA LTDA",
  "MARE ALTA COMUNICACAO",
  "JACARANDA SAUDE SA",
  "BURITI SISTEMAS LTDA",
];
export const PEOPLE = [
  "Marina Souza",
  "Rafael Lima",
  "Camila Rocha",
  "Diego Alves",
  "Larissa Melo",
  "Bruno Dias",
  "Paula Nunes",
];
export const CLIENTS = [
  "Estúdio Quintal",
  "Café Aroeira",
  "Clínica Bem Viver",
  "Loja Pé de Serra",
  "Agência Ponte",
];

export const GROCERIES = [
  "SUPERMERCADO BOM PRECO",
  "SUPERMERCADO VIZINHO",
  "MERCADO DA ESQUINA",
  "HORTIFRUTI VERDE VIDA",
  "ATACADAO DO POVO",
];
export const RESTAURANTS = [
  "RESTAURANTE SABOR CASEIRO",
  "IFOOD *PIZZARIA FORNO",
  "IFOOD *SUSHI KAZU",
  "LANCHONETE DO ZE",
  "RESTAURANTE TERRA MAR",
  "IFOOD *BURGER LAB",
  "RESTAURANTE MANDACARU",
];
export const BAKERIES = ["PADARIA TRIGO DOURADO", "PADARIA PAO QUENTE", "CAFETERIA GRAO NOBRE"];
export const FUEL = ["POSTO ESTRELA", "POSTO RODOVIA", "POSTO CENTRAL"];
export const PHARMACIES = ["DROGARIA SAO BENTO", "FARMACIA POPULAR VIDA", "DROGARIA NOVA ERA"];
export const SHOPS = [
  "MERCADO LIVRE*LOJA OFICIAL",
  "AMAZON BR",
  "SHOPEE*CASA E CIA",
  "LOJAS RENNER",
  "RIACHUELO",
];
export const HOME = ["LEROY MERLIN", "TOK STOK", "TELHANORTE"];
export const LEISURE = [
  "CINEMA ESTACAO",
  "INGRESSO SHOW AO VIVO",
  "TEATRO MUNICIPAL",
  "BAR DO PORTO",
  "BAR SAMBA DE RODA",
];
export const PETS = ["PETSHOP AMIGO FIEL", "COBASI", "VETERINARIO PATAS"];
export const CARE = ["BARBEARIA NAVALHA", "SALAO BELEZA PURA", "MANICURE STUDIO"];
export const SUBSCRIPTIONS: { name: string; price: [number, number]; category: string }[] = [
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
export const BIG_PURCHASES: {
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
export const TRIPS = [
  { airline: "LATAM AIRLINES", stay: "BOOKING.COM HOTEL" },
  { airline: "AZUL LINHAS AEREAS", stay: "AIRBNB * HOSPEDAGEM" },
  { airline: "GOL LINHAS AEREAS", stay: "HOTEL POUSADA MAR AZUL" },
];
