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
  /** Pontos da opção. Mais pontos = mais tolerância a risco. Não vai para o front. */
  points: number;
}

export interface QuestionnaireQuestion {
  id: string;
  label: string;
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

export const INVESTOR_QUESTIONNAIRE: InvestorQuestionnaire = {
  version: "2026-10-provisional-1",
  provisional: true,
  questions: [
    {
      id: "horizon",
      label: "Por quanto tempo você pretende deixar seu dinheiro investido?",
      options: [
        { id: "lt_1y", label: "Menos de 1 ano", points: 1 },
        { id: "1_3y", label: "De 1 a 3 anos", points: 2 },
        { id: "3_5y", label: "De 3 a 5 anos", points: 3 },
        { id: "gt_5y", label: "Mais de 5 anos", points: 4 },
      ],
    },
    {
      id: "goal",
      label: "Qual é o seu principal objetivo ao investir?",
      options: [
        { id: "preserve", label: "Proteger o que já tenho", points: 1 },
        { id: "income", label: "Ter uma renda extra com segurança", points: 2 },
        { id: "balanced", label: "Fazer o patrimônio crescer com equilíbrio", points: 3 },
        { id: "growth", label: "Buscar o maior crescimento, aceitando oscilações", points: 4 },
      ],
    },
    {
      id: "drawdown",
      label: "Se seus investimentos caíssem 15% em um mês, o que você faria?",
      options: [
        { id: "sell_all", label: "Resgataria tudo", points: 1 },
        { id: "sell_part", label: "Resgataria uma parte", points: 2 },
        { id: "hold", label: "Manteria e esperaria", points: 3 },
        { id: "buy_more", label: "Aproveitaria para investir mais", points: 4 },
      ],
    },
    {
      id: "experience",
      label: "Quais destes investimentos você já fez?",
      options: [
        { id: "none", label: "Nenhum, ou só poupança", points: 1 },
        { id: "fixed_income", label: "Renda fixa, como CDB ou Tesouro Direto", points: 2 },
        { id: "funds", label: "Fundos ou fundos imobiliários", points: 3 },
        { id: "equities", label: "Ações, ETFs ou criptoativos", points: 4 },
      ],
    },
    {
      id: "emergency_reserve",
      label: "Você tem uma reserva de emergência?",
      options: [
        { id: "none", label: "Não tenho", points: 1 },
        { id: "lt_3m", label: "Sim, para menos de 3 meses de gastos", points: 2 },
        { id: "3_6m", label: "Sim, para 3 a 6 meses de gastos", points: 3 },
        { id: "gt_6m", label: "Sim, para mais de 6 meses de gastos", points: 4 },
      ],
    },
    {
      id: "savings_rate",
      label: "Quanto da sua renda mensal você consegue investir?",
      options: [
        { id: "irregular", label: "Nada, ou só de vez em quando", points: 1 },
        { id: "lt_10", label: "Até 10%", points: 2 },
        { id: "10_20", label: "De 10% a 20%", points: 3 },
        { id: "gt_20", label: "Mais de 20%", points: 4 },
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
