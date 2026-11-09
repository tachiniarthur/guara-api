/**
 * Tipos de notificação e todos os textos em pt-BR, num lugar só. O texto é gerado na criação e
 * guardado na linha da inbox (o que o usuário viu não muda se o texto mudar depois).
 *
 * Para um tipo novo: acrescente em `NOTIFICATION_TYPES` (valores estáveis, viram coluna e
 * chave no front), declare os dados em `NotificationData` e escreva o template.
 *
 * TS puro, sem Nest.
 */
import { formatBRL, formatMoney } from "../money/money";
import { brDate } from "../reports/csv";
import {
  REPORT_TTL_DAYS,
  REPORT_TYPE_LABELS,
  type ReportFormat,
  type ReportType,
} from "../reports/labels";

export const NOTIFICATION_TYPES = [
  "price_alert_triggered",
  "test",
  "budget_threshold_reached",
  "budget_exceeded",
  "unusual_transaction",
  "report_ready",
  "consent_expiring",
  "consent_expired",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_CHANNELS = ["push", "email"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** Qual preferência do usuário liga ou desliga o tipo. `general` não tem chave própria. */
export type NotificationCategory = "price_alerts" | "budget_alerts" | "unusual_alerts" | "general";

export interface NotificationData {
  price_alert_triggered: {
    alertId: string;
    symbol: string;
    /** `buy`: avisar quando cair até o alvo; `sell`: quando subir até o alvo. */
    direction: "buy" | "sell";
    /** Alvo e preço em centavos da moeda do ativo (`currency`). */
    targetPriceCents: number;
    priceCents: number;
    /** Moeda do ativo; ausente nos avisos antigos = BRL. */
    currency?: string;
    /** Bolsa de fora (ex.: XNAS); ausente ou `null` = B3. */
    micCode?: string | null;
  };
  test: Record<string, never>;
  /** Gasto do mês chegou numa faixa de aviso do teto (80%). */
  budget_threshold_reached: BudgetNoticeData;
  /** Gasto do mês passou do teto (100%). */
  budget_exceeded: BudgetNoticeData;
  /** Compra fora do padrão do usuário (E09). */
  unusual_transaction: UnusualTransactionData;
  /** Relatório ou exportação pedido pelo usuário ficou pronto para baixar (E14). */
  report_ready: { exportId: string; type: ReportType; format: ReportFormat };
  /** O consentimento de Open Finance de uma conexão vence nos próximos dias (E11). */
  consent_expiring: ConsentNoticeData;
  /** O consentimento venceu: os dados daquele banco param de atualizar (E11). */
  consent_expired: ConsentNoticeData;
}

export type ConsentNoticeData = {
  connectionId: string;
  institutionName: string;
  /** Dia do vencimento em São Paulo, YYYY-MM-DD. */
  expiresOn: string;
  /** Dias até o vencimento (0 = hoje). */
  daysLeft: number;
};

const CONSENT_EMAIL_FOOTER =
  "Você recebeu este e-mail porque conectou um banco ao Guará pelo Open Finance. O " +
  "consentimento tem prazo definido pelo Banco Central e precisa ser renovado de tempos em tempos.";

export const UNUSUAL_REASONS = ["amount", "night", "new_category", "duplicate"] as const;
export type UnusualReason = (typeof UNUSUAL_REASONS)[number];

export type UnusualTransactionData = {
  transactionId: string;
  /** Do mais forte para o mais fraco; o primeiro vai no texto. */
  reasons: UnusualReason[];
  amountCents: number;
  /** Nome do estabelecimento, quando reconhecido (nunca a descrição crua do extrato). */
  merchantName: string | null;
  /** Nome pt-BR da categoria, para "categoria nova". */
  categoryName: string | null;
  occurredOn: string;
};

const UNUSUAL_REASON_TEXT: Record<UnusualReason, (data: UnusualTransactionData) => string> = {
  amount: () => "O valor está bem acima do que você costuma gastar ali.",
  night: () => "Foi de madrugada, horário em que você não costuma comprar.",
  new_category: (data) =>
    data.categoryName
      ? `É a primeira compra em ${data.categoryName} em 6 meses.`
      : "É a primeira compra nessa categoria em 6 meses.",
  duplicate: () => "Tem o mesmo valor e o mesmo lugar de outra compra nas últimas 24 horas.",
};

export type BudgetNoticeData = {
  budgetId: string;
  /** `null` = teto total do mês. */
  categoryId: string | null;
  /** Nome pt-BR da categoria ("Alimentação"); `null` no teto total. */
  categoryName: string | null;
  /** YYYY-MM. */
  month: string;
  band: number;
  spentCents: number;
  limitCents: number;
};

export interface RenderedNotification {
  title: string;
  body: string;
  email?: { subject: string; text: string; html: string };
}

interface NotificationTemplate<T extends NotificationType> {
  category: NotificationCategory;
  channels: readonly NotificationChannel[];
  render(data: NotificationData[T]): RenderedNotification;
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Corpo de e-mail simples: parágrafos e o rodapé de por que a pessoa recebeu. */
function email(subject: string, paragraphs: string[], footer: string) {
  const text = [...paragraphs, "", footer].join("\n\n").replace(/\n{3,}/g, "\n\n");
  const html = [
    '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2933">',
    ...paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`),
    `<p style="font-size:12px;color:#6b7280">${escapeHtml(footer)}</p>`,
    "</div>",
  ].join("");
  return { subject, text, html };
}

const budgetLabel = (data: BudgetNoticeData) =>
  data.categoryName ? `o teto de ${data.categoryName}` : "o teto do mês";

const BUDGET_EMAIL_FOOTER =
  "Você recebeu este e-mail porque criou tetos de gasto no Guará. Para parar, desligue os " +
  "avisos de tetos nas configurações do app.";

export const NOTIFICATION_TEMPLATES: { [T in NotificationType]: NotificationTemplate<T> } = {
  price_alert_triggered: {
    category: "price_alerts",
    channels: ["push", "email"],
    render({ symbol, direction, targetPriceCents, priceCents, currency = "BRL" }) {
      const kind = direction === "buy" ? "compra" : "venda";
      const title = `${symbol} chegou ao seu preço de ${kind}`;
      const body =
        `${symbol} está cotado a ${formatMoney(priceCents, currency)}. ` +
        `Seu alerta de ${kind} era em ${formatMoney(targetPriceCents, currency)}.`;
      return {
        title,
        body,
        email: email(
          title,
          [body, "Abra o Guará para ver o ativo e decidir o que fazer."],
          "Você recebeu este e-mail porque ativou alertas de preço no Guará. Para parar, " +
            "desligue os avisos por e-mail nas configurações do app.",
        ),
      };
    },
  },
  budget_threshold_reached: {
    category: "budget_alerts",
    channels: ["push", "email"],
    render(data) {
      const label = budgetLabel(data);
      const title = `Você já usou ${data.band}% d${label}`;
      const body =
        `Gastou ${formatBRL(data.spentCents)} de ${formatBRL(data.limitCents)} neste mês. ` +
        `Faltam ${formatBRL(Math.max(data.limitCents - data.spentCents, 0))}.`;
      return {
        title,
        body,
        email: email(
          title,
          [body, "Abra o Guará para ver onde foi o dinheiro."],
          BUDGET_EMAIL_FOOTER,
        ),
      };
    },
  },
  budget_exceeded: {
    category: "budget_alerts",
    channels: ["push", "email"],
    render(data) {
      const label = budgetLabel(data);
      const title = `Você passou d${label}`;
      const body =
        `Gastou ${formatBRL(data.spentCents)} neste mês, ` +
        `${formatBRL(data.spentCents - data.limitCents)} acima de ${formatBRL(data.limitCents)}.`;
      return {
        title,
        body,
        email: email(
          title,
          [body, "Abra o Guará para ver onde foi o dinheiro."],
          BUDGET_EMAIL_FOOTER,
        ),
      };
    },
  },
  unusual_transaction: {
    category: "unusual_alerts",
    channels: ["push", "email"],
    render(data) {
      const where = data.merchantName ? ` em ${data.merchantName}` : "";
      const title = `Compra fora do padrão: ${formatBRL(data.amountCents)}${where}`;
      const reason = UNUSUAL_REASON_TEXT[data.reasons[0] ?? "amount"](data);
      const body = `${reason} Foi você? Responda no app.`;
      return {
        title,
        body,
        email: email(
          title,
          [
            reason,
            "Abra o Guará e marque se reconhece a compra. Se não reconhecer, fale com o seu banco.",
          ],
          "Você recebeu este e-mail porque os avisos de compras fora do padrão estão ligados no " +
            "Guará. Para parar, desligue esses avisos nas configurações do app.",
        ),
      };
    },
  },
  report_ready: {
    category: "general",
    channels: ["push"],
    render({ type, format }) {
      return {
        title: "Seu relatório está pronto",
        body:
          `${REPORT_TYPE_LABELS[type]} (${format.toUpperCase()}) já pode ser baixado no app. ` +
          `O arquivo fica disponível por ${REPORT_TTL_DAYS} dias.`,
      };
    },
  },
  consent_expiring: {
    category: "general",
    channels: ["push", "email"],
    render(data) {
      const when =
        data.daysLeft <= 0 ? "hoje" : data.daysLeft === 1 ? "amanhã" : `em ${data.daysLeft} dias`;
      const title = `Sua conexão com ${data.institutionName} vence ${when}`;
      const body =
        `Renove o consentimento no app até ${brDate(data.expiresOn)} para continuar vendo as ` +
        "contas e os gastos desse banco.";
      return {
        title,
        body,
        email: email(
          title,
          [body, "Leva menos de um minuto e é feito no app do seu banco."],
          CONSENT_EMAIL_FOOTER,
        ),
      };
    },
  },
  consent_expired: {
    category: "general",
    channels: ["push", "email"],
    render(data) {
      const title = `Sua conexão com ${data.institutionName} venceu`;
      const body =
        "Os dados desse banco pararam de atualizar. Renove o consentimento no app para voltar a " +
        "ver contas e gastos; o histórico continua no Guará.";
      return { title, body, email: email(title, [body], CONSENT_EMAIL_FOOTER) };
    },
  },
  test: {
    category: "general",
    channels: ["push"],
    render: () => ({
      title: "Notificação de teste",
      body: "Se você está vendo isto, os avisos do Guará estão funcionando neste aparelho.",
    }),
  },
};

/** Renderiza o tipo com os dados (o compilador amarra um ao outro). */
export function renderNotification<T extends NotificationType>(
  type: T,
  data: NotificationData[T],
): RenderedNotification {
  return NOTIFICATION_TEMPLATES[type].render(data);
}
