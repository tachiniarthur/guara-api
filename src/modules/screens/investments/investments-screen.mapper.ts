import type { PortfolioOverview } from "@/modules/investments/investments.service";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import {
  changeDirection,
  countLabel,
  dateLabel,
  dayLabel,
  moneyLabel,
  moneyValue,
  monthName,
  monthYearLabel,
  percentValue,
  quantityLabel,
  wholeMoneyLabel,
  wholeMoneyValue,
} from "@/shared/format";
import type {
  Belonging,
  DuplicatePositionsResponse,
  DuplicateSide,
  DuplicatesScreenResponse,
  InvestmentSummaryResponse,
  InvestmentsScreenResponse,
  InvestorProfile,
  Position,
  PositionClass,
  PositionListResponse,
  PositionsScreenResponse,
  PriceAlert,
} from "@/shared/schemas";
import { toPriceAlertRow } from "../alerts/price-alert-row";
import { toAllocationView } from "./allocation-view";
import { belongingKindLabel } from "./belonging-screen.mapper";
import { toExposure } from "./country-exposure";
import { monthChangeLabel } from "./month-change";
import {
  latestValuationDay,
  positionCountLabel,
  sumValues,
  toNumber,
  toPositionItem,
} from "./position-item";

/** Quantas posições a visão geral mostra; as demais entram em "outras". */
const VISIBLE_POSITIONS = 8;

export interface InvestmentsScreenSources {
  overview: PortfolioOverview;
  profile: InvestorProfile | null;
  belongings: Belonging[];
  priceAlerts: PriceAlert[];
}

export function toInvestmentsScreen(
  { overview, profile, belongings, priceAlerts }: InvestmentsScreenSources,
  now: Date,
): InvestmentsScreenResponse {
  const { summary, positions, allocation, duplicates } = overview;
  const all = positions.data;
  const latestDay = latestValuationDay(all);
  return {
    isEmpty: all.length === 0 && belongings.length === 0 && priceAlerts.length === 0,
    updatedLabel: latestDay
      ? `Valores de ${dayLabel(latestDay, "dd/MM")}`
      : "Sem valores atualizados",
    duplicatesNote: overviewDuplicatesNote(duplicates.data.length),
    portfolio: toPortfolio(summary, now),
    positions: {
      count: all.length,
      countLabel: positionCountLabel(all.length),
      ...toTopPositions(positions, summary.investedCents),
    },
    exposure: toExposure(all),
    belongings: belongings.map(toBelongingRow),
    priceAlerts: priceAlerts.map(toPriceAlertRow),
    allocation: toAllocationView(allocation, profile, all.length),
  };
}

/** A carteira inteira, por classe e por origem. */
export function toPositionsScreen(list: PositionListResponse): PositionsScreenResponse {
  const { data } = list;
  const latestDay = latestValuationDay(data);
  const classes = toClasses(list);
  const manual = data.filter(({ source }) => source === "manual");
  const openFinance = data.filter(({ source }) => source !== "manual");
  return {
    count: data.length,
    countLabel: positionCountLabel(data.length),
    total: moneyValue(sumValues(data)),
    updatedLabel: latestDay
      ? `valores de ${dayLabel(latestDay, "dd/MM")}`
      : "sem valores atualizados",
    unvaluedNote: unvaluedNote(data.filter(({ valueCents }) => valueCents === null).length),
    classCountLabel: countLabel(classes.length, "classe", "classes"),
    classes,
    byOrigin: [
      { label: "Open Finance", value: originTotal(openFinance) },
      { label: "Cadastro manual", value: originTotal(manual) },
    ],
  };
}

export function toDuplicatesScreen({ data }: DuplicatePositionsResponse): DuplicatesScreenResponse {
  return {
    note: connectionDuplicatesNote(data),
    pairs: data.map(({ manual, openFinance }) => ({
      manualId: manual.id,
      manual: toDuplicateSide(manual),
      openFinance: toDuplicateSide(openFinance),
    })),
  };
}

function toPortfolio(
  summary: InvestmentSummaryResponse,
  now: Date,
): InvestmentsScreenResponse["portfolio"] {
  const { investedCents, monthChangeCents, year } = summary;
  const today = dayKeyInSaoPaulo(now);
  const monthsElapsed = Number(today.slice(5, 7));
  const averageCents = Math.round(summary.contributionsYearCents / monthsElapsed);
  return {
    invested: moneyValue(investedCents),
    monthChange: {
      label: monthChangeLabel(investedCents, monthChangeCents, monthName(today)),
      direction: changeDirection(monthChangeCents),
    },
    netWorth: moneyValue(summary.totalNetWorthCents),
    belongings: wholeMoneyValue(summary.belongings.netCents),
    stats: [
      {
        id: "contributions",
        label: `Aportes em ${year}`,
        value: wholeMoneyLabel(summary.contributionsYearCents),
        detail: `${wholeMoneyLabel(averageCents)} por mês, em média`,
      },
      {
        id: "dividends",
        label: `Proventos em ${year}`,
        value: wholeMoneyLabel(summary.dividendsYearCents),
        detail:
          summary.dividendsYearCents === null
            ? "Ainda não calculados por posição"
            : "Dividendos, JCP e rendimentos",
      },
    ],
  };
}

function toTopPositions(
  list: PositionListResponse,
  investedCents: number,
): Pick<InvestmentsScreenResponse["positions"], "classes" | "others"> {
  // A lista já vem da maior para a menor.
  const visibleIds = new Set(list.data.slice(0, VISIBLE_POSITIONS).map(({ id }) => id));
  const others = list.data.slice(VISIBLE_POSITIONS);
  const othersCents = sumValues(others);
  return {
    classes: toClasses(list)
      .map((group) => ({
        ...group,
        positions: group.positions.filter(({ id }) => visibleIds.has(id)),
      }))
      .filter(({ positions }) => positions.length > 0),
    others:
      others.length === 0
        ? null
        : {
            label: others.length === 1 ? "Outra posição" : `Outras ${others.length} posições`,
            total: moneyValue(othersCents),
            share: percentValue(investedCents === 0 ? null : (othersCents / investedCents) * 100),
          },
  };
}

function toClasses({ groups }: PositionListResponse): PositionClass[] {
  return (groups ?? []).map((group) => ({
    assetClass: group.assetClass,
    label: group.label,
    countLabel: positionCountLabel(group.positions.length),
    total: moneyValue(group.valueCents),
    share: percentValue(toNumber(group.pct)),
    positions: group.positions.map(toPositionItem),
  }));
}

function toBelongingRow(belonging: Belonging): InvestmentsScreenResponse["belongings"][number] {
  const kind = belongingKindLabel(belonging.kind);
  const debt = belonging.debtCents ? wholeMoneyLabel(belonging.debtCents) : null;
  const valuedMonth = monthYearLabel(belonging.valueDate);
  return {
    id: belonging.id,
    kind: belonging.kind,
    name: belonging.name,
    value: wholeMoneyValue(belonging.valueCents),
    detail: `${kind} · ${debt ? "financiado" : "quitado"}`,
    shortDetail: `${kind} · ${debt ? `saldo devedor ${debt}` : "quitado"}`,
    source: `Estimativa sua · informada em ${valuedMonth}`,
    shortSource: `Valor estimado por você em ${valuedMonth}`,
    debtLabel: debt ? `Saldo devedor ${debt}` : "Quitado",
  };
}

function toDuplicateSide(position: Position): DuplicateSide {
  const isManual = position.source === "manual";
  return {
    name: position.name,
    details: [
      {
        label: isManual ? "Valor informado" : "Valor hoje",
        value: moneyLabel(position.valueCents),
      },
      { label: "Quantidade", value: position.symbol ? quantityLabel(position.quantity) : "—" },
      isManual
        ? { label: "Cadastrado", value: `${dateLabel(position.createdAt)} · à mão` }
        : { label: "Atualizado", value: `${updatedDay(position)} · sozinho` },
    ],
  };
}

function updatedDay({ valuedOn, updatedAt }: Position): string {
  return valuedOn ? dayLabel(valuedOn) : dateLabel(updatedAt);
}

function originTotal(positions: Position[]): string {
  return `${positionCountLabel(positions.length)} · ${moneyLabel(sumValues(positions))}`;
}

function unvaluedNote(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? "1 posição está sem valor e não entra no total."
    : `${count} posições estão sem valor e não entram no total.`;
}

function overviewDuplicatesNote(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? "Um cadastro manual parece repetir um investimento do Open Finance; a carteira pode estar contando duas vezes."
    : `${count} cadastros manuais parecem repetir investimentos do Open Finance; a carteira pode estar contando duas vezes.`;
}

function connectionDuplicatesNote(pairs: DuplicatePositionsResponse["data"]): string | null {
  const [first] = pairs;
  if (!first) return null;
  const found =
    pairs.length === 1
      ? `${first.openFinance.name} chegou pelo Open Finance e também está no seu cadastro manual.`
      : `${pairs.length} investimentos do Open Finance também estão no seu cadastro manual.`;
  return `${found} Você escolhe se exclui o manual ou mantém separado.`;
}
