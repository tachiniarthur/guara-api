import type { Random } from "./random";

/*
 * Conversas de exemplo com o Lobo Guará. As respostas são qualitativas (sem números que
 * possam contradizer os dados semeados); quem quiser os números pergunta no chat de verdade.
 */

export interface DemoMessage {
  role: "user" | "assistant";
  text: string;
}

export interface DemoConversation {
  title: string;
  /** Há quantos dias foi a conversa. */
  daysAgo: number;
  messages: DemoMessage[];
}

const POOL: Omit<DemoConversation, "daysAgo">[] = [
  {
    title: "Para onde foi o dinheiro do mês",
    messages: [
      { role: "user", text: "Onde eu mais gastei este mês?" },
      {
        role: "assistant",
        text: "Alimentação lidera, puxada por restaurantes e delivery. Transporte vem logo atrás, quase tudo em corridas de app. Quer que eu monte um teto para alimentação?",
      },
      { role: "user", text: "Quero sim, mas com folga." },
      {
        role: "assistant",
        text: "Combinado: sugiro um teto um pouco acima da sua média dos últimos 3 meses. Eu aviso quando chegar perto.",
      },
    ],
  },
  {
    title: "Rebalancear a carteira",
    messages: [
      { role: "user", text: "Minha carteira está de acordo com meu perfil?" },
      {
        role: "assistant",
        text: "Está perto. A renda fixa está um pouco acima do alvo do seu perfil e a renda variável um pouco abaixo. Não precisa vender nada: dá para ajustar direcionando os próximos aportes.",
      },
    ],
  },
  {
    title: "Quanto sobra para viajar?",
    messages: [
      { role: "user", text: "Consigo juntar para a viagem até a data da meta?" },
      {
        role: "assistant",
        text: "No ritmo atual, chega perto, mas fica um pouco curto. Aumentando um pouco o aporte mensal, você fecha a meta no prazo. Quer simular?",
      },
    ],
  },
  {
    title: "Compra de madrugada",
    messages: [
      { role: "user", text: "Que compra é essa de madrugada no cartão?" },
      {
        role: "assistant",
        text: 'Foi uma compra online fora do seu horário de costume e com valor bem acima da sua média. Se não reconhece, marque como "não reconheço" e fale com o banco pelo app dele.',
      },
    ],
  },
  {
    title: "Alerta da ação",
    messages: [
      { role: "user", text: "Me avisa se a ação cair mais?" },
      {
        role: "assistant",
        text: "Criei o alerta: aviso por notificação e e-mail quando a cotação chegar no alvo. Cada alerta dispara uma vez só.",
      },
    ],
  },
  {
    title: "Aposentadoria",
    messages: [
      { role: "user", text: "Quanto preciso guardar por mês para me aposentar?" },
      {
        role: "assistant",
        text: "Depende da renda que você quer e da idade. Usei sua carteira atual como ponto de partida e as taxas de referência de hoje; a simulação ficou salva no simulador.",
      },
    ],
  },
  {
    title: "Dúvida sobre CDB",
    messages: [
      { role: "user", text: "CDB tem garantia?" },
      {
        role: "assistant",
        text: "Tem: o FGC garante até um limite por CPF e por instituição. Vale olhar também o prazo de resgate antes de aplicar.",
      },
    ],
  },
  {
    title: "Assinaturas que subiram",
    messages: [
      { role: "user", text: "Alguma assinatura ficou mais cara?" },
      {
        role: "assistant",
        text: "Sim, uma delas subiu nos últimos meses. As outras seguem com o mesmo valor. Quer ver a lista completa em Assinaturas?",
      },
    ],
  },
];

export function generateConversations(random: Random, count?: number): DemoConversation[] {
  return random
    .sample(POOL, count ?? random.int(4, 6))
    .map((conversation) => ({ ...conversation, daysAgo: random.int(0, 45) }))
    .sort((a, b) => b.daysAgo - a.daysAgo);
}
