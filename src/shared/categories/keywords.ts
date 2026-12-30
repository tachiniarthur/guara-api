/**
 * Meios de pagamento que aparecem no lugar da loja: saem do texto antes da busca, para
 * "MERCADO PAGO" não virar supermercado.
 */
export const PAYMENT_SERVICE_PHRASES: readonly string[] = ["mercado pago", "mercadopago"];

/**
 * Palavras-chave da descrição do lançamento → categoria (PROVISÓRIO). Comparação por palavra
 * inteira no texto normalizado (`normalizeText`), para "oi" não casar com "oito". A primeira
 * que casar vence; as mais específicas vêm antes.
 */
export const CATEGORY_KEYWORDS: ReadonlyArray<{ phrases: readonly string[]; categoryId: string }> =
  [
    {
      phrases: ["ifood", "rappi", "restaurante", "lanchonete", "burger king", "mcdonalds"],
      categoryId: "restaurants",
    },
    { phrases: ["padaria", "panificadora", "cafeteria", "starbucks"], categoryId: "bakery" },
    {
      phrases: ["supermercado", "carrefour", "pao de acucar", "assai", "atacadao", "hortifruti"],
      categoryId: "groceries",
    },
    {
      phrases: [
        "uber",
        "99app",
        "99 pop",
        "posto",
        "shell",
        "ipiranga",
        "estacionamento",
        "sem parar",
        "metro",
        "bilhete unico",
      ],
      categoryId: "transport",
    },
    {
      phrases: [
        "netflix",
        "spotify",
        "disney",
        "hbo",
        "prime video",
        "youtube premium",
        "deezer",
        "globoplay",
      ],
      categoryId: "subscriptions",
    },
    {
      phrases: [
        "drogasil",
        "droga raia",
        "drogaria",
        "farmacia",
        "pague menos",
        "laboratorio",
        "hospital",
        "clinica",
      ],
      categoryId: "health",
    },
    { phrases: ["aluguel", "condominio", "imobiliaria"], categoryId: "housing" },
    {
      phrases: [
        "enel",
        "sabesp",
        "copel",
        "cemig",
        "light",
        "comgas",
        "conta de luz",
        "conta de agua",
      ],
      categoryId: "bills",
    },
    { phrases: ["iptu", "ipva", "darf", "das mei", "tarifa", "anuidade"], categoryId: "taxes" },
    {
      phrases: ["escola", "faculdade", "universidade", "curso", "udemy", "alura"],
      categoryId: "education",
    },
    { phrases: ["cinema", "ingresso", "sympla", "teatro", "show"], categoryId: "leisure" },
    {
      phrases: ["latam", "gol linhas", "azul linhas", "booking", "airbnb", "hotel", "decolar"],
      categoryId: "travel",
    },
    { phrases: ["petshop", "pet shop", "petz", "cobasi", "veterinario"], categoryId: "pets" },
    { phrases: ["salao", "barbearia", "cabeleireiro", "manicure"], categoryId: "personal_care" },
    { phrases: ["magazine luiza", "magalu", "kabum", "fast shop"], categoryId: "electronics" },
    { phrases: ["leroy merlin", "tok stok", "telhanorte"], categoryId: "home" },
    {
      phrases: [
        "amazon",
        "mercado livre",
        "mercadolivre",
        "shopee",
        "aliexpress",
        "renner",
        "riachuelo",
        "c a",
      ],
      categoryId: "shopping",
    },
    // Depois das frases com "mercado": sozinha, a palavra é o mercado do bairro.
    { phrases: ["mercado"], categoryId: "groceries" },
    { phrases: ["salario", "folha de pagamento", "pagto salario"], categoryId: "salary" },
  ];
