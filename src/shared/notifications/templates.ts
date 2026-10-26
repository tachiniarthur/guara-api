/**
 * Tipos de notificação e todos os textos em pt-BR, num lugar só. O texto é gerado na criação e
 * guardado na linha da inbox (o que o usuário viu não muda se o texto mudar depois).
 *
 * Para um tipo novo: acrescente em `NOTIFICATION_TYPES` (valores estáveis, viram coluna e
 * chave no front), declare os dados em `NotificationData` e escreva o template.
 *
 * TS puro, sem Nest.
 */
import { formatBRL } from "../money/money";

export const NOTIFICATION_TYPES = [
  "price_alert_triggered",
  "test",
  "budget_threshold_reached",
  "budget_exceeded",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_CHANNELS = ["push", "email"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** Qual preferência do usuário liga ou desliga o tipo. `general` não tem chave própria. */
export type NotificationCategory = "price_alerts" | "budget_alerts" | "general";

export interface NotificationData {
  price_alert_triggered: {
    alertId: string;
    symbol: string;
    /** `buy`: avisar quando cair até o alvo; `sell`: quando subir até o alvo. */
    direction: "buy" | "sell";
    targetPriceCents: number;
    priceCents: number;
  };
  test: Record<string, never>;
  /** Gasto do mês chegou numa faixa de aviso do teto (80%). */
  budget_threshold_reached: BudgetNoticeData;
  /** Gasto do mês passou do teto (100%). */
  budget_exceeded: BudgetNoticeData;
}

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
    render({ symbol, direction, targetPriceCents, priceCents }) {
      const kind = direction === "buy" ? "compra" : "venda";
      const title = `${symbol} chegou ao seu preço de ${kind}`;
      const body =
        `${symbol} está cotado a ${formatBRL(priceCents)}. ` +
        `Seu alerta de ${kind} era em ${formatBRL(targetPriceCents)}.`;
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
