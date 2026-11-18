/**
 * Questionário de perfil de investidor (suitability).
 *
 * ⚠️ PROVISÓRIO. Perguntas, opções, pontos, faixas e alocações-alvo são decisão de produto que
 * ainda não existe: tudo aqui é um rascunho para o fluxo funcionar de ponta a ponta e precisa
 * de revisão antes de ir para usuários. Mudou algo? Troque a `version`: cada resposta guarda a
 * versão e a alocação-alvo que valeram no momento.
 *
 * TS puro (vai para `packages/types`): o front renderiza o questionário a partir daqui.
 */
import type { AllocationByClass } from "../portfolio/asset-classes";

export const INVESTOR_PROFILES = ["conservative", "moderate", "aggressive"] as const;
export type InvestorProfileKind = (typeof INVESTOR_PROFILES)[number];

export interface QuestionnaireOption {
  id: string;
  label: string;
  /** A opção em poucas palavras, para o resumo das respostas. */
  short: string;
  /** Pontos da opção. Mais pontos = mais tolerância a risco. Não vai para o front. */
  points: number;
}

export interface QuestionnaireQuestion {
  id: string;
  label: string;
  /** Rótulo curto da pergunta no resumo das respostas ("Prazo"). */
  summary: string;
  /** "Por que perguntamos isso?". */
  why: string;
  options: readonly QuestionnaireOption[];
}

export interface InvestorQuestionnaire {
  version: string;
  provisional: boolean;
  questions: readonly QuestionnaireQuestion[];
  /** Faixas pela soma dos pontos, em ordem: o perfil é o da primeira com `score <= maxScore`. */
  scoreRanges: readonly { profile: InvestorProfileKind; maxScore: number }[];
  profiles: Record<InvestorProfileKind, { label: string; description: string }>;
  targetAllocations: Record<InvestorProfileKind, AllocationByClass>;
}

/**
 * Perguntas e textos do design do site e do app (17/11/2026); pontos, faixas e alocações
 * continuam provisórios. Em "Objetivo", a renda extra todo mês pesa menos que crescer no longo
 * prazo (a ordem das opções é a do design, não a dos pontos).
 */
export const INVESTOR_QUESTIONNAIRE: InvestorQuestionnaire = {
  version: "2026-11-1",
  provisional: true,
  questions: [
    {
      id: "goal",
      label: "Qual é o seu principal objetivo ao investir?",
      summary: "Objetivo",
      why: "O objetivo define quanto risco faz sentido. Quem quer proteger o dinheiro precisa de mais renda fixa; quem pensa em décadas pode aceitar mais oscilação.",
      options: [
        {
          id: "protect",
          label: "Proteger o que já tenho",
          short: "Proteger o que já tem",
          points: 1,
        },
        {
          id: "save_for_goal",
          label: "Juntar para um objetivo nos próximos anos",
          short: "Juntar para um objetivo",
          points: 2,
        },
        {
          id: "long_term_growth",
          label: "Fazer o patrimônio crescer no longo prazo",
          short: "Crescer no longo prazo",
          points: 4,
        },
        {
          id: "monthly_income",
          label: "Ter uma renda extra todo mês",
          short: "Renda extra todo mês",
          points: 3,
        },
      ],
    },
    {
      id: "horizon",
      label: "Por quanto tempo você pretende deixar o dinheiro investido?",
      summary: "Prazo",
      why: "Quanto mais longo o prazo, mais tempo o investimento tem para se recuperar de quedas. Prazos curtos pedem aplicações que não oscilam.",
      options: [
        { id: "lt_1y", label: "Menos de 1 ano", short: "Menos de 1 ano", points: 1 },
        { id: "1_3y", label: "De 1 a 3 anos", short: "1 a 3 anos", points: 2 },
        { id: "3_10y", label: "De 3 a 10 anos", short: "3 a 10 anos", points: 3 },
        { id: "gt_10y", label: "Mais de 10 anos", short: "Mais de 10 anos", points: 4 },
      ],
    },
    {
      id: "drawdown",
      label: "Se seus investimentos caíssem 15% em um mês, o que você faria?",
      summary: "Queda de 15%",
      why: "Mostra quanta oscilação você aguenta na prática. Vender na queda transforma a oscilação em perda, então isso pesa na divisão da carteira.",
      options: [
        {
          id: "sell_all",
          label: "Venderia tudo para não perder mais",
          short: "Venderia tudo",
          points: 1,
        },
        { id: "sell_part", label: "Venderia uma parte", short: "Venderia uma parte", points: 2 },
        {
          id: "hold",
          label: "Manteria e esperaria recuperar",
          short: "Manteria e esperaria",
          points: 3,
        },
        {
          id: "buy_more",
          label: "Aproveitaria para investir mais",
          short: "Investiria mais",
          points: 4,
        },
      ],
    },
    {
      id: "experience",
      label: "Quanto você conhece de investimentos?",
      summary: "Experiência",
      why: "Ajuda a explicar as coisas no nível certo e a não sugerir produtos que você ainda não conhece.",
      options: [
        { id: "none", label: "Nunca investi", short: "Nunca investiu", points: 1 },
        {
          id: "fixed_income",
          label: "Conheço poupança e renda fixa (CDB, Tesouro)",
          short: "Poupança e renda fixa",
          points: 2,
        },
        {
          id: "funds_some_stocks",
          label: "Invisto em renda fixa e fundos, e um pouco em ações",
          short: "Renda fixa, fundos e um pouco de ações",
          points: 3,
        },
        {
          id: "diversified",
          label: "Invisto há anos em vários tipos, inclusive exterior, cripto e estruturados",
          short: "Vários tipos, inclusive exterior, cripto e estruturados",
          points: 4,
        },
      ],
    },
    {
      id: "savings_rate",
      label: "Quanto da sua renda mensal você consegue investir?",
      summary: "Parte da renda",
      why: "Quem investe uma parte maior da renda tem mais folga para enfrentar oscilações. Usamos isso só para calibrar o perfil, não para julgar seus gastos.",
      options: [
        { id: "none", label: "Nada por enquanto", short: "Nada por enquanto", points: 1 },
        { id: "lt_10", label: "Até 10%", short: "Até 10%", points: 2 },
        { id: "10_25", label: "De 10% a 25%", short: "10% a 25%", points: 3 },
        { id: "gt_25", label: "Mais de 25%", short: "Mais de 25%", points: 4 },
      ],
    },
    {
      id: "liquidity",
      label:
        "Se precisar de dinheiro de repente, quanto do que investiu você talvez tenha que resgatar?",
      summary: "Resgate de surpresa",
      why: "Dinheiro que pode ser resgatado a qualquer momento precisa ficar em aplicações com liquidez diária. Isso muda a divisão da carteira.",
      options: [
        { id: "almost_all", label: "Quase tudo", short: "Quase tudo", points: 1 },
        { id: "more_than_half", label: "Mais da metade", short: "Mais da metade", points: 2 },
        { id: "small_part", label: "Uma parte pequena", short: "Uma parte pequena", points: 3 },
        {
          id: "has_reserve",
          label: "Nada, tenho uma reserva separada",
          short: "Nada, tem reserva separada",
          points: 4,
        },
      ],
    },
  ],
  // 6 perguntas de 1 a 4 pontos: soma de 6 a 24.
  scoreRanges: [
    { profile: "conservative", maxScore: 11 },
    { profile: "moderate", maxScore: 18 },
    { profile: "aggressive", maxScore: 24 },
  ],
  profiles: {
    conservative: {
      label: "Conservador",
      description: "Prioriza a segurança e a liquidez, aceitando um retorno menor.",
    },
    moderate: {
      label: "Moderado",
      description: "Busca equilíbrio entre segurança e crescimento, tolerando alguma oscilação.",
    },
    aggressive: {
      label: "Arrojado",
      description: "Aceita oscilações maiores em busca de mais retorno no longo prazo.",
    },
  },
  targetAllocations: {
    conservative: {
      fixed_income: "80.00",
      equities: "10.00",
      real_estate: "10.00",
      alternatives: "0.00",
    },
    moderate: {
      fixed_income: "50.00",
      equities: "30.00",
      real_estate: "15.00",
      alternatives: "5.00",
    },
    aggressive: {
      fixed_income: "25.00",
      equities: "50.00",
      real_estate: "15.00",
      alternatives: "10.00",
    },
  },
};

/** Respostas: id da pergunta → id da opção escolhida. */
export type QuestionnaireAnswers = Record<string, string>;

export interface QuestionnaireResult {
  score: number;
  profile: InvestorProfileKind;
  targetAllocation: AllocationByClass;
}

export class QuestionnaireError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuestionnaireError";
  }
}

/**
 * Soma os pontos e encontra o perfil. Exige todas as perguntas respondidas, uma opção válida em
 * cada e nenhuma resposta a mais (a validação de entrada da API já garante; aqui é a regra).
 */
export function scoreQuestionnaire(
  answers: QuestionnaireAnswers,
  questionnaire: InvestorQuestionnaire = INVESTOR_QUESTIONNAIRE,
): QuestionnaireResult {
  const known = new Set(questionnaire.questions.map((question) => question.id));
  for (const id of Object.keys(answers)) {
    if (!known.has(id)) throw new QuestionnaireError(`pergunta desconhecida: ${id}`);
  }

  let score = 0;
  for (const question of questionnaire.questions) {
    const answer = answers[question.id];
    if (answer === undefined) throw new QuestionnaireError(`pergunta sem resposta: ${question.id}`);
    const option = question.options.find((item) => item.id === answer);
    if (!option) throw new QuestionnaireError(`opção inválida em ${question.id}: ${answer}`);
    score += option.points;
  }

  const range = questionnaire.scoreRanges.find((item) => score <= item.maxScore);
  if (!range) throw new QuestionnaireError(`pontuação fora das faixas: ${score}`);
  return {
    score,
    profile: range.profile,
    targetAllocation: { ...questionnaire.targetAllocations[range.profile] },
  };
}
