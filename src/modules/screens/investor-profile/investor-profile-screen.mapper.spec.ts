import type {
  InvestorProfile,
  InvestorProfilePreview,
  QuestionnaireResponse,
} from "@/shared/schemas";
import { toProfileResult } from "./investor-profile-screen.mapper";

const allocation = (fixed: string, equities: string, alternatives: string) => [
  { assetClass: "fixed_income" as const, label: "Renda fixa", targetPct: fixed },
  { assetClass: "equities" as const, label: "Renda variável", targetPct: equities },
  { assetClass: "alternatives" as const, label: "Alternativos", targetPct: alternatives },
];

const questionnaire: QuestionnaireResponse = {
  version: "1",
  provisional: true,
  questions: [
    {
      id: "goal",
      label: "Qual é o objetivo?",
      summary: "Objetivo",
      why: "",
      options: [{ id: "growth", label: "Fazer crescer", short: "Crescer" }],
    },
  ],
  profiles: [
    {
      profile: "conservative",
      label: "Conservador",
      description: "",
      targetAllocation: allocation("90.00", "10.00", "0.00"),
    },
    {
      profile: "aggressive",
      label: "Arrojado",
      description: "",
      targetAllocation: allocation("40.00", "50.00", "10.00"),
    },
  ],
};
const suggested = { profile: "aggressive", label: "Arrojado" } as InvestorProfilePreview;
const current = {
  profile: "conservative",
  label: "Conservador",
  createdAt: "2026-09-23T15:00:00.000Z",
} as InvestorProfile;

const textOf = (parts: { text: string }[]) => parts.map((part) => part.text).join("");

describe("toProfileResult", () => {
  const result = toProfileResult({
    questionnaire,
    answers: { goal: "growth" },
    suggested,
    current,
  });

  it("resume as respostas e soma a parte de risco de cada perfil", () => {
    expect(result.answers).toEqual([{ label: "Objetivo", value: "Crescer" }]);
    expect(result.profiles.map((profile) => profile.riskShare.formatted)).toEqual(["10%", "60%"]);
    expect(result.profiles[1]?.effects[0]?.text).toBe(
      "A Alocação compara a sua carteira com as 3 classes do perfil Arrojado.",
    );
    expect(result.profiles[1]?.effects[1]?.text).toContain("passar 2 p.p. do alvo");
  });

  it("compara cada par de perfis nos dois sentidos", () => {
    expect(result.comparisons).toEqual([
      {
        from: "conservative",
        to: "aggressive",
        isRiskier: true,
        differences: [
          { assetClass: "fixed_income", points: -50 },
          { assetClass: "equities", points: 40 },
          { assetClass: "alternatives", points: 10 },
        ],
      },
      expect.objectContaining({ from: "aggressive", to: "conservative", isRiskier: false }),
    ]);
  });

  it("diz o que muda ao salvar", () => {
    expect(result.change.isSameProfile).toBe(false);
    expect(textOf(result.change.message)).toBe(
      "Antes: Conservador, respondido em 23/09/2026. Agora: Arrojado. Ao salvar, a Alocação passa a comparar a sua carteira com o novo perfil.",
    );
    const first = toProfileResult({ questionnaire, answers: {}, suggested, current: null });
    expect(textOf(first.change.message)).toBe(
      "Ao salvar, a Alocação passa a comparar a sua carteira com o alvo Arrojado.",
    );
  });
});
