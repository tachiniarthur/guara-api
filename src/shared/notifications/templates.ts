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

export const NOTIFICATION_TYPES = ["price_alert_triggered", "test"] as const;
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
}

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
