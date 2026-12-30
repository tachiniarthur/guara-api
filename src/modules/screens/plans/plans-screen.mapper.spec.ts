import type { CurrentPlan } from "@/common/plans";
import { PLANS } from "@/shared/plans";
import { toPlansScreen } from "./plans-screen.mapper";

const NOW = new Date("2026-09-12T15:00:00Z");

const subscription: CurrentPlan = {
  plan: PLANS.plus,
  status: "active",
  source: "manual",
  currentPeriodEnd: new Date("2026-10-10T15:00:00Z"),
  billingPeriod: "monthly",
  pendingBillingPeriod: null,
  startedAt: new Date("2026-09-10T15:00:00Z"),
  endsAt: null,
};

/** O espaço do valor não quebra a linha; nos textos esperados ele vira um espaço comum. */
const plain = (text: string | undefined | null) => text?.replaceAll("\u00a0", " ");

describe("toPlansScreen", () => {
  const screen = toPlansScreen({ subscription, usedBanks: 2, usedQuestions: 12 }, NOW);

  it("uso e cobrança do plano em vigor", () => {
    expect(screen.subtitle).toBe("Você está no Plus: 4 bancos e 40 perguntas por mês");
    expect(screen.current).toMatchObject({
      planId: "plus",
      renewalLabel: "Assinatura mensal · renova em 10/10/2026",
      nextChargeLabel: "10/10",
      banks: { used: 2, limit: 4, label: "2 de 4" },
      questions: { monthName: "setembro", label: "12 de 40", usedPct: 30 },
    });
    expect(plain(screen.current?.billing.priceLabel)).toBe("R$ 43,90 por mês");
    expect(plain(screen.current?.billing.otherPeriodText)).toBe(
      "No anual, o Plus sai por R$ 39,51/mês, cobrado R$ 474,12 por ano: você economiza R$ 52,68.",
    );
  });

  it("no anual, mostra o total e o que muda no mensal", () => {
    const annual = toPlansScreen(
      {
        subscription: { ...subscription, billingPeriod: "annual", currentPeriodEnd: null },
        usedBanks: 0,
        usedQuestions: 0,
      },
      NOW,
    );
    expect(annual.current).toMatchObject({
      renewalLabel: "Assinatura anual",
      nextChargeLabel: null,
      billing: { periodLabel: "Anual", otherPeriod: "monthly" },
    });
    expect(plain(annual.current?.billing.priceLabel)).toBe("R$ 474,12 por ano (R$ 39,51/mês)");
  });

  it("cancelada mostra até quando vale", () => {
    const canceled = toPlansScreen(
      { subscription: { ...subscription, status: "canceled" }, usedBanks: 0, usedQuestions: 0 },
      NOW,
    );
    expect(canceled.current?.renewalLabel).toBe(
      "Assinatura mensal cancelada · vale até 10/10/2026",
    );
  });

  it("os textos dos planos saem dos limites do catálogo", () => {
    const [basic, plus, pro] = screen.plans;
    expect(basic?.highlights).toEqual([
      "Conta do banco pelo Open Finance, só leitura",
      "Lançamentos à mão ou pela IA, além do banco",
      "Até 2 tetos de gasto e 2 alertas de preço",
      "Até 2 metas",
      "Histórico de 3 meses",
      "Relatório do mês atual, sem exportação",
      "1 simulação por mês",
      "Suporte por e-mail",
    ]);
    expect(plus?.highlights).toEqual([
      "Tudo do Básico",
      "Até 6 tetos de gasto e 6 alertas de preço",
      "Histórico de 12 meses",
      "Relatórios com exportação em PDF, Excel e CSV",
      "Simulador sem limite, até 4 metas e simulações salvas",
      "Análise detalhada de cada investimento: cotação, desempenho e proventos",
    ]);
    expect(pro?.highlights).toEqual([
      "Tudo do Plus",
      "Tetos de gasto e alertas de preço sem limite",
      "Até 8 metas",
      "Histórico completo",
      "Suporte por e-mail e WhatsApp",
    ]);
    expect(basic?.features.filter((feature) => !feature.isIncluded)).toEqual([
      { label: "Exportar relatórios", isIncluded: false },
      { label: "Simulações salvas", isIncluded: false },
      { label: "Análise detalhada de cada investimento", isIncluded: false },
      { label: "Suporte por WhatsApp", isIncluded: false },
    ]);
    expect(basic?.features[0]?.label).toBe("1 banco conectado pelo Open Finance");
    expect(new Set(screen.plans.map((plan) => plan.features.length)).size).toBe(1);
  });

  it("compara os planos recurso a recurso", () => {
    const rows = Object.fromEntries(
      screen.comparison.map((row) => [row.feature, row.values.map((value) => value.label)]),
    );
    expect(rows).toEqual({
      "Bancos pelo Open Finance": ["1", "4", "6"],
      "Lançar à mão ou pela IA": ["Sim", "Sim", "Sim"],
      "Perguntas ao Guará": ["20/mês", "40/mês", "70/mês"],
      "Tetos de gasto": ["Até 2", "Até 6", "Sem limite"],
      "Alertas de preço": ["Até 2", "Até 6", "Sem limite"],
      Histórico: ["3 meses", "12 meses", "Completo"],
      Relatórios: ["Só o mês atual", "Completos", "Completos"],
      "Exportar relatórios": ["—", "PDF, Excel e CSV", "PDF, Excel e CSV"],
      Simulador: ["1 por mês", "Sem limite", "Sem limite"],
      Metas: ["Até 2", "Até 4", "Até 8"],
      "Simulações salvas": ["—", "Sim", "Sim"],
      "Análise de cada investimento": ["—", "Sim", "Sim"],
      Suporte: ["E-mail", "E-mail", "E-mail e WhatsApp"],
    });
  });

  it("avisa só nos planos em que os bancos conectados não cabem; sem plano, nada é atual", () => {
    expect(screen.plans.map((plan) => plan.downgradeNotice?.short ?? null)).toEqual([
      "Só 1 banco fica conectado.",
      null,
      null,
    ]);
    const without = toPlansScreen({ subscription: null, usedBanks: 2, usedQuestions: 0 }, NOW);
    expect(without.current).toBeNull();
    expect(without.plans.every((plan) => !plan.isCurrent && !plan.downgradeNotice)).toBe(true);
  });
});
