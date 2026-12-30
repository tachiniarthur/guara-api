import { categoryNames } from "@/shared/categories";
import type { Account, Category, Subscription } from "@/shared/schemas";
import { toCalendarNote } from "./subscription-calendar";
import {
  type SubscriptionDetailSources,
  toSubscriptionDetailScreen,
} from "./subscription-detail.mapper";
import { toSubscriptionCalendarScreen, toSubscriptionsScreen } from "./subscriptions-screen.mapper";

const now = new Date("2026-11-10T15:00:00-03:00");
const sources = {
  accounts: [{ id: "acc", type: "credit_card", institutionName: "Banco Dev" }] as Account[],
  categories: categoryNames([
    { id: "leisure", name: "Lazer", subcategories: [{ id: "streaming", name: "Streaming" }] },
  ] as unknown as Category[]),
};

const subscription = (changes: Partial<Subscription>): Subscription =>
  ({
    id: "s1",
    name: "Netflix",
    categoryId: "streaming",
    accountId: "acc",
    period: "monthly",
    amountCents: 4_490,
    monthlyAmountCents: changes.amountCents ?? 4_490,
    lastChargeOn: "2026-11-08",
    nextChargeOn: "2026-12-08",
    chargeDay: changes.nextChargeOn ? Number(changes.nextChargeOn.slice(8)) : 8,
    priceIncrease: null,
    status: "active",
    source: "detected",
    ...changes,
  }) as Subscription;

const spotify = subscription({
  id: "s2",
  name: "Spotify",
  amountCents: 2_190,
  lastChargeOn: "2026-10-20",
  nextChargeOn: "2026-11-20",
});
const domain = subscription({
  id: "s3",
  name: "Domínio",
  categoryId: null,
  accountId: null,
  source: "manual",
  period: "yearly",
  amountCents: 12_000,
  monthlyAmountCents: 1_000,
  lastChargeOn: null,
  nextChargeOn: "2027-02-28",
});
const listOf = (...data: Subscription[]) => ({
  data,
  monthlyTotalCents: data.reduce((sum, item) => sum + item.monthlyAmountCents, 0),
});

/** O Intl separa "R$" do número com espaço que não quebra; nos textos esperados vai o comum. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;

describe("toSubscriptionsScreen", () => {
  const screen = plain(
    toSubscriptionsScreen(listOf(spotify, subscription({}), domain), sources, now),
  );

  it("lista com conta, categoria e próxima cobrança", () => {
    expect(screen.items[0]).toEqual({
      id: "s2",
      name: "Spotify",
      detail: "Streaming · Banco Dev crédito",
      nextChargeLabel: "Próxima cobrança em 20 nov",
      amount: { cents: 2_190, formatted: "R$ 21,90" },
      periodLabel: "por mês",
      priceIncreaseLabel: null,
    });
    expect(screen.items[2]).toMatchObject({
      detail: "Sem categoria · Cadastrada por você",
      periodLabel: "por ano",
    });
  });

  it("resumo soma a anual dividida por 12", () => {
    expect(screen.stats).toEqual({
      activeCount: 3,
      monthlyTotal: { cents: 7_680, formatted: "R$ 76,80" },
      yearlyTotal: { cents: 92_160, formatted: "R$ 921,60" },
      average: { cents: 2_560, formatted: "R$ 25,60" },
    });
  });

  it("calendário do mês sem a anual de fevereiro", () => {
    expect(screen.calendar).toMatchObject({
      dayCount: 30,
      days: [
        { day: 8, description: "8 de novembro: Netflix" },
        { day: 20, description: "20 de novembro: Spotify" },
      ],
      note: "R$ 44,90 até o dia 15 (1 cobrança) e R$ 21,90 depois (1 cobrança).",
    });
  });

  it("dica: maior aumento, ou o total sem aumento", () => {
    expect(screen.tip).toEqual({
      text:
        "Suas 3 assinaturas somam R$ 76,80 por mês, R$ 921,60 por ano. " +
        "Quer ver quanto sobraria cortando uma?",
      subscriptionId: null,
    });
    const raised = subscription({
      priceIncrease: { previousAmountCents: 3_990, changedOn: "2026-11-08", pct: "12.53" },
    });
    expect(plain(toSubscriptionsScreen(listOf(raised), sources, now)).tip).toEqual({
      text: "Netflix subiu 12,5%, de R$ 39,90 para R$ 44,90. No ano, são R$ 60,00 a mais.",
      subscriptionId: "s1",
    });
    expect(toSubscriptionsScreen(listOf(), sources, now).tip).toBeNull();
  });
});

describe("toSubscriptionCalendarScreen", () => {
  const { months } = plain(
    toSubscriptionCalendarScreen(listOf(spotify, subscription({}), domain), now),
  );

  it("doze meses; a anual só no mês dela, no último dia que existe", () => {
    expect(months.map(({ month }) => month)).toEqual(
      ["2026-11", "2026-12", "2027-01", "2027-02"].concat(
        Array.from({ length: 8 }, (_, index) => `2027-${String(index + 3).padStart(2, "0")}`),
      ),
    );
    expect(months[3]).toMatchObject({
      title: "Fevereiro de 2027",
      dayCount: 28,
      firstWeekday: 1,
      summary: "3 assinaturas · R$ 186,80",
    });
    expect(months[3]?.days.at(-1)?.charges[0]).toMatchObject({
      name: "Domínio",
      position: 2,
      detail: "28/02 · cobrança anual",
    });
  });

  it("a do dia 31 volta ao dia 31 depois de um mês curto", () => {
    const gym = subscription({ nextChargeOn: "2027-02-28", chargeDay: 31 });
    const { months: withGym } = toSubscriptionCalendarScreen(listOf(gym), now);
    expect(withGym.slice(3, 6).map(({ days }) => days[0]?.day)).toEqual([28, 31, 30]);
  });

  it("só diz já cobrada quando a cobrança do mês apareceu", () => {
    const late = subscription({ id: "s4", lastChargeOn: "2026-10-05", nextChargeOn: "2026-11-05" });
    const { months: withLate } = toSubscriptionCalendarScreen(
      listOf(late, subscription({}), spotify),
      now,
    );
    expect(withLate[0]?.days.flatMap(({ charges }) => charges.map(({ detail }) => detail))).toEqual(
      ["05/11 · cobrança prevista", "08/11 · já cobrada", "20/11 · próxima cobrança"],
    );
  });

  it("frase de quando as cobranças caem", () => {
    const charge = (day: number) => ({ subscription: spotify, day });
    expect(toCalendarNote([], "2026-11")).toBe("Nenhuma cobrança prevista em novembro.");
    expect(toCalendarNote([charge(3)], "2026-11")).toContain("Todas vencem até o dia 15");
    expect(toCalendarNote([charge(16)], "2026-11")).toContain("segunda quinzena");
  });
});

describe("toSubscriptionDetailScreen", () => {
  const detailSources: SubscriptionDetailSources = {
    ...sources,
    subscription: subscription({
      priceIncrease: { previousAmountCents: 3_990, changedOn: "2026-11-08", pct: "12.53" },
    }),
    charges: [
      { occurredOn: "2026-11-08", amountCents: 4_490 },
      { occurredOn: "2026-10-08", amountCents: 3_990 },
    ],
    months: ["2026-09", "2026-10", "2026-11"],
    active: listOf(subscription({})),
  };
  const detail = plain(toSubscriptionDetailScreen(detailSources, now));

  it("histórico dos meses que o plano mostra e a próxima cobrança prevista", () => {
    expect(detail.history).toMatchObject({
      summary: "Últimos 3 meses · R$ 84,80",
      description: "Netflix: set 0,00, out 39,90, nov 44,90, dez 44,90 (o último é previsto)",
      forecastNote: "*dezembro previsto",
    });
    expect(detail.history.bars.at(-1)).toEqual({
      label: "dez*",
      amount: { cents: 4_490, formatted: "44,90" },
      isForecast: true,
    });
    expect(detail.history.recentCharges[0]?.dateLabel).toBe("08/11/2026");
  });

  it("aumento, custo por ano e como cancelar", () => {
    expect(detail).toMatchObject({
      scheduleLabel: "todo dia 8",
      nextChargeLabel: "08/12/2026",
      yearlyTotal: { formatted: "R$ 538,80" },
      yearlyNote: "com o novo preço",
      priceIncrease: {
        label: "Subiu R$ 5,00",
        percentLabel: "+12,5%",
        since: "08/11/2026",
        yearlyNote: "No ano, são R$ 60,00 a mais do que você pagava.",
      },
      tip: "Esta é sua única assinatura: R$ 44,90 por mês. Quer ver quanto sobraria cortando?",
    });
    expect(detail.cancelSteps[2]).toBe("Cancele antes de 08/12 para não pagar a próxima cobrança.");
  });

  it("a parada não tem próxima cobrança nem previsão", () => {
    const stopped = subscription({ status: "stopped", nextChargeOn: "2026-10-08" });
    const screen = plain(
      toSubscriptionDetailScreen({ ...detailSources, subscription: stopped }, now),
    );
    expect(screen).toMatchObject({ scheduleLabel: null, nextChargeLabel: "—" });
    expect(screen.history.forecastNote).toBeNull();
    expect(screen.cancelSteps[2]).toBe("Cancele antes da próxima cobrança.");
  });

  it("anual sem cobrança no mês que vem não tem previsão", () => {
    const yearly = plain(
      toSubscriptionDetailScreen({ ...detailSources, subscription: domain, charges: [] }, now),
    );
    expect(yearly.scheduleLabel).toBe("todo ano em 28 de fev");
    expect(yearly.history.forecastNote).toBeNull();
    expect(yearly.history.bars).toHaveLength(3);
    expect(yearly.priceIncrease).toBeNull();
  });
});
