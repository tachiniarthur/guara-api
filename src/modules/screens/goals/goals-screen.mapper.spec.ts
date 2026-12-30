import type { Goal, SpendingMonthlyResponse } from "@/shared/schemas";
import { type GoalPosition, toGoalView } from "./goal-view";
import {
  type GoalsScreenSources,
  toGoalPositionOptions,
  toGoalPreview,
  toGoalsScreen,
} from "./goals-screen.mapper";

const now = new Date("2026-11-10T15:00:00-03:00");
const today = "2026-11-10";
const POSITION_ID = "6e0f3a52-3f4e-4d1b-9a57-0b6a2f6c1a01";
const positions: GoalPosition[] = [
  { id: POSITION_ID, symbol: "BOVA11", name: "Ibovespa", valueCents: 250_000 },
  { id: "6e0f3a52-3f4e-4d1b-9a57-0b6a2f6c1a02", symbol: null, name: "CDB", valueCents: null },
];
const monthly = {
  hasAccounts: true,
  months: [{ month: "2026-11", balanceCents: 123_400 }],
} as SpendingMonthlyResponse;

function goalOf(changes: Partial<Goal> = {}, progress: Partial<Goal["progress"]> = {}): Goal {
  return {
    id: "g1",
    name: "Reserva",
    targetCents: 1_000_000,
    targetDate: "2027-06-30",
    targetTodayCents: 970_000,
    progressSource: "manual",
    currentAmountCents: 400_000,
    positionIds: [],
    progress: {
      currentCents: 400_000,
      pct: "40.00",
      remainingCents: 600_000,
      achieved: false,
      monthsLeft: 7,
      unvaluedPositions: 0,
      requiredContribution: {
        monthlyTodayCents: 85_000,
        firstNominalCents: 85_000,
        lastNominalCents: 85_000,
      },
      ...progress,
    },
    assumptions: {
      annualReturnPct: "10.65",
      annualInflationPct: "4",
      annualReturnSource: "cdi",
      annualReturnReason: "Pelo CDI.",
    },
    disclaimer: "Estimativa.",
    createdAt: "2026-08-01T12:00:00.000Z",
    ...changes,
  } as Goal;
}

const achieved = goalOf(
  { id: "g2", name: "Viagem", targetDate: "2026-12-31" },
  { achieved: true, pct: "120.00", currentCents: 1_200_000, requiredContribution: null },
);
const overdue = goalOf(
  { id: "g3", name: "Curso", targetDate: "2026-10-01" },
  { monthsLeft: 0, requiredContribution: null },
);
const screenOf = (changes: Partial<GoalsScreenSources>) =>
  toGoalsScreen({ goals: [], positions, monthly, limit: null, ...changes }, now);

/** O Intl separa "R$" do número com espaço que não quebra; nos textos esperados vai o comum. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;

describe("uma meta", () => {
  it("traz valores, prazo, ritmo e premissas prontos", () => {
    expect(plain(toGoalView(goalOf(), positions, today))).toMatchObject({
      sourceLabel: "Valor informado por você",
      status: "in_progress",
      statusLabel: "Em andamento",
      saved: { cents: 400_000, formatted: "R$ 4.000" },
      target: { formatted: "R$ 10.000" },
      remaining: { formatted: "R$ 6.000,00" },
      progressPct: 40,
      monthlyLabel: "R$ 850/mês",
      dueLabel: "até jun/2027",
      targetDateLabel: "30/06/2027",
      timeLeftLabel: "faltam 7 meses",
      targetToday: { formatted: "R$ 9.700,00" },
      assumptions: [
        { label: "Rendimento estimado", value: "10,65% ao ano" },
        { label: "Inflação estimada", value: "4% ao ano" },
      ],
      createdLabel: "Criada em 01/08/2026",
    });
  });

  it("os marcos seguem o progresso", () => {
    const { milestones } = toGoalView(goalOf(), positions, today);
    expect(milestones.map(({ isReached }) => isReached)).toEqual([true, false, false, false]);
    expect(milestones.at(-1)?.title).toBe("Meta completa");
  });

  it("99,6% não vira meta completa; atingida é sempre 100%", () => {
    expect(toGoalView(goalOf({}, { pct: "99.60" }), positions, today).progressPct).toBe(99);
    expect(toGoalView(achieved, positions, today)).toMatchObject({
      progressPct: 100,
      status: "achieved",
      monthlyLabel: "meta atingida",
    });
  });

  it("o prazo só vence depois do dia", () => {
    const lastDay = goalOf({ targetDate: today }, { monthsLeft: 0 });
    expect(toGoalView(lastDay, positions, today)).toMatchObject({
      status: "in_progress",
      timeLeftLabel: "falta menos de 1 mês",
    });
    expect(toGoalView(overdue, positions, today)).toMatchObject({
      status: "overdue",
      timeLeftLabel: "prazo vencido",
      monthlyLabel: "—",
    });
  });

  it("pelas posições: nomes, valores e o aviso das sem valor", () => {
    const goal = goalOf(
      { progressSource: "positions", positionIds: positions.map(({ id }) => id) },
      { unvaluedPositions: 1 },
    );
    expect(plain(toGoalView(goal, positions, today))).toMatchObject({
      sourceLabel: "BOVA11 · CDB",
      positions: [
        { name: "BOVA11", value: { formatted: "R$ 2.500,00" } },
        { name: "CDB", value: { cents: null, formatted: "—" } },
      ],
      unvaluedPositionsNote: "1 posição está sem valor e não entra no guardado.",
    });
  });
});

describe("resumo das metas", () => {
  it("soma o guardado de todas e o planejado só das abertas", () => {
    expect(plain(screenOf({ goals: [achieved, goalOf()] }).summary)).toEqual({
      saved: { cents: 1_600_000, formatted: "R$ 16.000" },
      plannedMonthlyLabel: "R$ 850/mês",
      plannedMonthlyNote: "para 1 meta em andamento",
      monthBalance: { cents: 123_400, formatted: "R$ 1.234" },
      monthBalanceNote: "em novembro",
      tip: "Uma meta já foi atingida. A mais próxima é Reserva, até jun/2027: pede cerca de R$ 850 por mês.",
    });
  });

  it("uma meta vencida não é a mais próxima", () => {
    expect(screenOf({ goals: [overdue, goalOf()] }).summary.tip).toContain("é Reserva");
    expect(screenOf({ goals: [overdue] }).summary.tip).toContain("prazo de Curso já passou");
    expect(screenOf({ goals: [achieved] }).summary.tip).toContain("Todas as metas foram atingidas");
  });
});

describe("uso do plano", () => {
  it("diz quantas metas cabem e se dá para criar outra", () => {
    const goals = [goalOf(), achieved];
    expect(screenOf({ goals, limit: 4 }).usage).toEqual({
      label: "2 de 4 metas do plano",
      canCreate: true,
      limitNote: null,
    });
    expect(screenOf({ goals, limit: 2 }).usage).toMatchObject({
      canCreate: false,
      limitNote: "Você usa as 2 metas do seu plano.",
    });
    expect(screenOf({ goals }).usage).toMatchObject({ label: "2 metas", canCreate: true });
  });
});

describe("meta nova", () => {
  it("lista as posições pelo código e nome", () => {
    expect(plain(toGoalPositionOptions(positions)).data[0]).toEqual({
      id: POSITION_ID,
      label: "BOVA11 · Ibovespa",
      value: { cents: 250_000, formatted: "R$ 2.500,00" },
    });
  });

  it("a prévia usa o valor informado ou a soma das posições", () => {
    const query = { targetCents: 1_000_000, targetDate: "2027-06-30", currentAmountCents: 300_000 };
    expect(plain(toGoalPreview(query, positions, now))).toEqual({
      remaining: { cents: 700_000, formatted: "R$ 7.000,00" },
      monthsLabel: "7 meses",
      monthly: { cents: 100_000, formatted: "R$ 1.000,00" },
    });
    expect(
      toGoalPreview({ ...query, positionIds: [POSITION_ID] }, positions, now).remaining.cents,
    ).toBe(750_000);
  });
});
