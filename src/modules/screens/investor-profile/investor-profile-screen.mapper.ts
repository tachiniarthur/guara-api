import { dateLabel, emphasizedText, numberLabel, percentValue, plainText } from "@/shared/format";
import { ALIGNED_TOLERANCE_PP, type AssetClass } from "@/shared/portfolio";
import type {
  InvestorProfile,
  InvestorProfileOption,
  InvestorProfilePreview,
  InvestorProfileResultResponse,
  InvestorQuestionnaireScreenResponse,
  QuestionnaireResponse,
} from "@/shared/schemas";

type TargetAllocation = InvestorProfile["targetAllocation"];
type QuestionnaireProfile = QuestionnaireResponse["profiles"][number];

/** Classes que contam como risco na comparação entre perfis. */
const RISK_CLASSES: ReadonlySet<AssetClass> = new Set(["equities", "alternatives"]);

export function toQuestionnaireScreen(
  questionnaire: QuestionnaireResponse,
  current: InvestorProfile | null,
): InvestorQuestionnaireScreenResponse {
  return {
    version: questionnaire.version,
    questions: questionnaire.questions.map(({ id, label, why, options }) => ({
      id,
      label,
      why,
      options: options.map((option) => ({ id: option.id, label: option.label })),
    })),
    profiles: questionnaire.profiles.map(({ profile, label }) => ({ kind: profile, label })),
    current: current && {
      kind: current.profile,
      label: current.label,
      answeredOn: dateLabel(current.createdAt),
      targets: toTargets(current.targetAllocation),
    },
  };
}

interface ResultSources {
  questionnaire: QuestionnaireResponse;
  answers: Record<string, string>;
  suggested: InvestorProfilePreview;
  current: InvestorProfile | null;
}

export function toProfileResult(sources: ResultSources): InvestorProfileResultResponse {
  const { questionnaire, answers, suggested, current } = sources;
  return {
    suggested: suggested.profile,
    answers: questionnaire.questions.flatMap(({ id, summary, options }) => {
      const chosen = options.find((option) => option.id === answers[id]);
      return chosen ? [{ label: summary, value: chosen.short }] : [];
    }),
    profiles: questionnaire.profiles.map(toProfileOption),
    comparisons: compareProfiles(questionnaire.profiles),
    change: describeChange(suggested, current),
  };
}

function toTargets(allocation: TargetAllocation): InvestorProfileOption["targets"] {
  return allocation.map(({ assetClass, label, targetPct }) => ({
    assetClass,
    label,
    share: percentValue(Number(targetPct)),
  }));
}

function toProfileOption(profile: QuestionnaireProfile): InvestorProfileOption {
  const { label, targetAllocation } = profile;
  const tolerance = numberLabel(Number(ALIGNED_TOLERANCE_PP));
  return {
    kind: profile.profile,
    label,
    description: profile.description,
    riskShare: percentValue(
      targetAllocation
        .filter(({ assetClass }) => RISK_CLASSES.has(assetClass))
        .reduce((total, { targetPct }) => total + Number(targetPct), 0),
    ),
    targets: toTargets(targetAllocation),
    effects: [
      {
        kind: "comparison",
        title: "Carteira comparada ao alvo",
        text: `A Alocação compara a sua carteira com as ${targetAllocation.length} classes do perfil ${label}.`,
      },
      {
        kind: "off_target",
        title: "Aviso quando sair do alvo",
        text: `Se uma classe passar ${tolerance} p.p. do alvo, você vê isso em Investimentos e na Alocação.`,
      },
      {
        kind: "no_action",
        title: "Nada muda sem você",
        text: "O Guará só lê seus dados. Comprar, vender ou mover dinheiro é sempre com você.",
      },
    ],
  };
}

/** Todos os pares de perfis; a ordem do questionário vai do mais cuidadoso ao mais ousado. */
function compareProfiles(
  profiles: QuestionnaireProfile[],
): InvestorProfileResultResponse["comparisons"] {
  return profiles.flatMap((from, fromLevel) =>
    profiles
      .map((to, toLevel) => ({ to, isRiskier: toLevel > fromLevel }))
      .filter(({ to }) => to !== from)
      .map(({ to, isRiskier }) => ({
        from: from.profile,
        to: to.profile,
        isRiskier,
        differences: to.targetAllocation.map(({ assetClass, targetPct }) => ({
          assetClass,
          points: Number(targetPct) - targetOf(from, assetClass),
        })),
      })),
  );
}

function targetOf(profile: QuestionnaireProfile, assetClass: AssetClass): number {
  const target = profile.targetAllocation.find((item) => item.assetClass === assetClass);
  return Number(target?.targetPct ?? 0);
}

/** "Antes: Moderado… Agora: Arrojado." com o que muda ao salvar. */
function describeChange(
  suggested: InvestorProfilePreview,
  current: InvestorProfile | null,
): InvestorProfileResultResponse["change"] {
  if (!current) {
    return {
      isSameProfile: false,
      message: [
        plainText(
          `Ao salvar, a Alocação passa a comparar a sua carteira com o alvo ${suggested.label}.`,
        ),
      ],
    };
  }
  const isSameProfile = current.profile === suggested.profile;
  return {
    isSameProfile,
    message: [
      plainText("Antes: "),
      emphasizedText(current.label),
      plainText(`, respondido em ${dateLabel(current.createdAt)}. Agora: `),
      emphasizedText(suggested.label),
      plainText(
        isSameProfile
          ? ". Seu perfil continua o mesmo; ao salvar, a data é atualizada."
          : ". Ao salvar, a Alocação passa a comparar a sua carteira com o novo perfil.",
      ),
    ],
  };
}
