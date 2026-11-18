import { ASSET_CLASSES } from "../portfolio/asset-classes";
import {
  INVESTOR_PROFILES,
  INVESTOR_QUESTIONNAIRE as Q,
  QuestionnaireError,
  type QuestionnaireAnswers,
  scoreQuestionnaire,
} from "./questionnaire";

/** Responde cada pergunta com a opção de posição `pick(i)` na ordem dos pontos (0 = a de menos). */
const answer = (pick: (questionIndex: number) => number): QuestionnaireAnswers =>
  Object.fromEntries(
    Q.questions.map((q, i) => [
      q.id,
      [...q.options].sort((a, b) => a.points - b.points)[pick(i)]!.id,
    ]),
  );

/** "12.50" → 1250, sem float. */
const hundredths = (value: string) => {
  const [int, frac = ""] = value.split(".");
  return Number(int) * 100 + Number(frac.padEnd(2, "0"));
};

describe("questionário de perfil de investidor (provisório)", () => {
  it("cada pergunta tem resumo, o porquê e opções com rótulo curto e pontos de 1 a 4", () => {
    for (const question of Q.questions) {
      expect(question.summary).not.toBe("");
      expect(question.why).not.toBe("");
      expect(question.options.map((o) => o.points).sort()).toEqual([1, 2, 3, 4]);
      for (const option of question.options) expect(option.short).not.toBe("");
    }
    // Renda extra todo mês pesa menos que crescer no longo prazo.
    const goal = Q.questions.find((q) => q.id === "goal")!;
    expect(goal.options.map((o) => o.points)).toEqual([1, 2, 4, 3]);
  });

  it("tem 6 perguntas com ids únicos e opções com ids únicos", () => {
    expect(Q.questions).toHaveLength(6);
    expect(new Set(Q.questions.map((q) => q.id)).size).toBe(6);
    for (const question of Q.questions) {
      expect(new Set(question.options.map((o) => o.id)).size).toBe(question.options.length);
    }
  });

  it("as faixas cobrem toda pontuação possível, em ordem", () => {
    const min = Q.questions.reduce(
      (sum, q) => sum + Math.min(...q.options.map((o) => o.points)),
      0,
    );
    const max = Q.questions.reduce(
      (sum, q) => sum + Math.max(...q.options.map((o) => o.points)),
      0,
    );
    expect(Q.scoreRanges.at(-1)!.maxScore).toBeGreaterThanOrEqual(max);
    expect(Q.scoreRanges[0]!.maxScore).toBeGreaterThanOrEqual(min);
    const limits = Q.scoreRanges.map((range) => range.maxScore);
    expect([...limits].sort((a, b) => a - b)).toEqual(limits);
    expect(Q.scoreRanges.map((range) => range.profile)).toEqual([...INVESTOR_PROFILES]);
  });

  it("cada alocação-alvo cobre as 4 classes e soma 100%", () => {
    for (const profile of INVESTOR_PROFILES) {
      const allocation = Q.targetAllocations[profile];
      expect(Object.keys(allocation).sort()).toEqual([...ASSET_CLASSES].sort());
      const total = Object.values(allocation).reduce((sum, value) => sum + hundredths(value), 0);
      expect(total).toBe(100_00);
    }
  });

  it("menor pontuação é conservador e maior é arrojado", () => {
    expect(scoreQuestionnaire(answer(() => 0))).toMatchObject({
      score: 6,
      profile: "conservative",
    });
    expect(scoreQuestionnaire(answer(() => 3))).toMatchObject({ score: 24, profile: "aggressive" });
  });

  it("respeita os limites das faixas (11/12 e 18/19)", () => {
    // 5 respostas de 2 pontos + 1 de 1 = 11; trocar a de 1 por 2 dá 12.
    expect(scoreQuestionnaire(answer((i) => (i === 0 ? 0 : 1))).profile).toBe("conservative");
    expect(scoreQuestionnaire(answer(() => 1))).toMatchObject({ score: 12, profile: "moderate" });
    expect(scoreQuestionnaire(answer(() => 2))).toMatchObject({ score: 18, profile: "moderate" });
    expect(scoreQuestionnaire(answer((i) => (i === 0 ? 3 : 2)))).toMatchObject({
      score: 19,
      profile: "aggressive",
    });
  });

  it("devolve uma cópia da alocação-alvo do perfil", () => {
    const result = scoreQuestionnaire(answer(() => 1));
    expect(result.targetAllocation).toEqual(Q.targetAllocations.moderate);
    expect(result.targetAllocation).not.toBe(Q.targetAllocations.moderate);
  });

  it("recusa resposta faltando, opção inválida ou pergunta desconhecida", () => {
    const full = answer(() => 0);
    const { horizon: _omit, ...missing } = full;
    expect(() => scoreQuestionnaire(missing)).toThrow(QuestionnaireError);
    expect(() => scoreQuestionnaire({ ...full, horizon: "never" })).toThrow(/opção inválida/);
    expect(() => scoreQuestionnaire({ ...full, extra: "x" })).toThrow(/desconhecida/);
  });
});
