import type { AccountBalance, AccountType } from "@/modules/accounts/accounts.service";
import type { Connection } from "@/modules/connections/connections.service";
import type { ConnectionStatus } from "@/shared/connections";
import {
  EMPTY_LABEL,
  countLabel,
  dateLabel,
  emphasizedText,
  initialsLabel,
  plainText,
  relativeInstantLabel,
} from "@/shared/format";
import type { PlanDefinition } from "@/shared/plans";
import type {
  ConnectionHealth,
  ConnectionItem,
  InvestorProfile,
  MeResponse,
  ProfileScreenResponse,
  ShellResponse,
  TextPart,
} from "@/shared/schemas";

interface ShellSources {
  user: MeResponse;
  plan: PlanDefinition | null;
  connectionCount: number;
  unreadNotifications: number;
}

export function toShell(sources: ShellSources): ShellResponse {
  const fullName = sources.user.displayName?.trim() || null;
  return {
    firstName: fullName?.split(/\s+/)[0] ?? null,
    fullName,
    initials: fullName && initialsLabel(fullName),
    banksLabel: banksLabel(sources.connectionCount, sources.plan),
    unreadNotifications: sources.unreadNotifications,
  };
}

function banksLabel(count: number, plan: PlanDefinition | null): string {
  if (!plan) return countLabel(count, "banco conectado", "bancos conectados");
  return `${count} de ${plan.limits.bankConnections} bancos conectados`;
}

interface ProfileSources {
  user: MeResponse;
  plan: PlanDefinition | null;
  investor: InvestorProfile | null;
  banks: Connection[];
  accounts: AccountBalance[];
}

export function toProfileScreen(sources: ProfileSources, now: Date): ProfileScreenResponse {
  const { user, plan, investor, banks, accounts } = sources;
  const limit = plan?.limits.bankConnections ?? null;
  return {
    account: { displayName: user.displayName, phone: user.phone, cpfMasked: user.cpfMasked },
    investorProfile: investor && {
      label: investor.label,
      detail: `Respondido em ${answeredOnLabel(investor.createdAt)} · vale só para Investimentos`,
    },
    banks: {
      planName: plan?.name ?? null,
      used: banks.length,
      limit,
      usageLabel: limit === null ? String(banks.length) : `${banks.length} de ${limit}`,
      remainingLabel: limit === null ? null : remainingLabel(limit - banks.length),
      connections: banks.map((bank) => toConnectionItem(bank, accounts, now)),
    },
  };
}

/** "23 set 2026". */
const answeredOnLabel = (instant: string) => dateLabel(instant, "d MMM yyyy").replace(".", "");

function remainingLabel(remaining: number): string {
  if (remaining <= 0) return "Você já usa todas as conexões do seu plano";
  return `Você ainda tem ${countLabel(remaining, "conexão", "conexões")} no seu plano`;
}

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Conta",
  savings: "Poupança",
  credit_card: "Cartão de crédito",
};

function toConnectionItem(
  connection: Connection,
  accounts: AccountBalance[],
  now: Date,
): ConnectionItem {
  const types = accounts
    .filter(({ connectionId }) => connectionId === connection.id)
    .map(({ type }) => type);
  const { lastSyncedAt, consentExpiresAt } = connection;
  return {
    id: connection.id,
    institutionName: connection.institutionName,
    ...CONNECTION_HEALTH[connection.status],
    message: connectionMessage(connection),
    scope: Object.entries(ACCOUNT_TYPE_LABELS)
      .filter(([type]) => types.includes(type as AccountType))
      .map(([, label]) => label),
    lastSyncedLabel: lastSyncedAt ? relativeInstantLabel(lastSyncedAt, now) : EMPTY_LABEL,
    consentExpiresLabel: consentExpiresAt ? dateLabel(consentExpiresAt) : EMPTY_LABEL,
  };
}

const CONNECTION_HEALTH: Record<
  ConnectionStatus,
  { health: ConnectionHealth; healthLabel: string }
> = {
  active: { health: "working", healthLabel: "Funcionando" },
  syncing: { health: "updating", healthLabel: "Atualizando" },
  pending_user: { health: "attention", healthLabel: "Esperando você" },
  expiring: { health: "attention", healthLabel: "Renove em breve" },
  expired: { health: "failed", healthLabel: "Autorização vencida" },
  revoked: { health: "failed", healthLabel: "Desconectado" },
  error: { health: "failed", healthLabel: "Sem atualizar" },
};

function connectionMessage(connection: Connection): TextPart[] {
  const { institutionName: name, status, consentExpiresAt } = connection;
  switch (status) {
    case "active":
      return [
        plainText(
          `Tudo certo. Seus gastos e saldo do ${name} chegam sozinhos, várias vezes ao dia. Não precisa fazer nada.`,
        ),
      ];
    case "syncing":
      return [plainText(`Estamos buscando os dados do ${name}. Isso leva alguns minutos.`)];
    case "pending_user":
      return [plainText(`O ${name} espera uma confirmação sua para liberar os dados.`)];
    case "expiring":
      return [
        plainText("A autorização termina em "),
        emphasizedText(
          consentExpiresAt ? dateLabel(consentExpiresAt, "d 'de' MMMM") : "poucos dias",
        ),
        plainText(`. Depois disso, gastos e saldo do ${name} param de atualizar.`),
      ];
    case "expired":
      return [
        plainText(
          `A autorização terminou, e os gastos e o saldo do ${name} pararam de atualizar. O histórico continua no Guará.`,
        ),
      ];
    case "revoked":
      return [plainText(`O ${name} foi desconectado. O histórico continua no Guará.`)];
    case "error":
      return [
        plainText(
          `Não conseguimos atualizar os dados do ${name} na última tentativa. Vamos tentar de novo.`,
        ),
      ];
  }
}
