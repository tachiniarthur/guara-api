import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import { CONNECTION_STATUSES, type ConnectionStatus } from "@/shared/connections";
import { ConnectionsRepository } from "./connections.repository";

export interface Connection {
  id: string;
  institutionName: string;
  status: ConnectionStatus;
  /** Vencimento do consentimento (ISO); `null` se o banco não informou. */
  consentExpiresAt: string | null;
  /** Última sincronização (ISO); `null` se nunca sincronizou. */
  lastSyncedAt: string | null;
}

export interface ConnectionsSummary {
  /** Conexões que não foram revogadas. */
  connected: number;
  byStatus: Record<ConnectionStatus, number>;
  /** Precisam de ação do usuário: vencendo, vencidas ou com erro. */
  needsAttention: number;
  /** Vencimento de consentimento mais próximo entre as não revogadas (ISO); `null` sem nenhum. */
  nextConsentExpiresAt: string | null;
  /** Sincronização mais recente (ISO); `null` sem nenhuma. */
  lastSyncedAt: string | null;
}

/**
 * Contrato C1: conexões de Open Finance do usuário (o painel, o perfil e a exclusão de conta
 * usam). Recebe o executor de quem chama (`withUser()` no HTTP, `ServiceDatabase` no worker). A
 * E01 acrescenta o resto (conectar, revogar...).
 */
@Injectable()
export class ConnectionsService {
  constructor(private readonly repository: ConnectionsRepository) {}

  /** Conexões não revogadas com o id no provedor (a exclusão de conta revoga na Malvo). */
  async providerItems(
    db: DbExecutor,
    userId: string,
  ): Promise<Array<{ id: string; provider: string; providerItemId: string }>> {
    const rows = await this.repository.listNotRevoked(db, userId);
    return rows.map(({ id, provider, providerItemId }) => ({ id, provider, providerItemId }));
  }

  /** Conexões não revogadas, sem os dados do provedor. */
  async list(db: DbExecutor, userId: string): Promise<Connection[]> {
    const rows = await this.repository.listNotRevoked(db, userId);
    return rows.map((row) => ({
      id: row.id,
      institutionName: row.institutionName,
      status: row.status as ConnectionStatus,
      consentExpiresAt: row.consentExpiresAt?.toISOString() ?? null,
      lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    }));
  }

  async summary(db: DbExecutor, userId: string): Promise<ConnectionsSummary> {
    const connections = await this.list(db, userId);
    const byStatus = countByStatus(connections);
    const syncs = knownInstants(connections.map(({ lastSyncedAt }) => lastSyncedAt));
    const expiries = knownInstants(connections.map(({ consentExpiresAt }) => consentExpiresAt));
    return {
      connected: connections.length,
      byStatus,
      needsAttention: byStatus.expiring + byStatus.expired + byStatus.error,
      nextConsentExpiresAt: expiries[0] ?? null,
      lastSyncedAt: syncs.at(-1) ?? null,
    };
  }
}

function countByStatus(connections: Connection[]): Record<ConnectionStatus, number> {
  const counts = Object.fromEntries(CONNECTION_STATUSES.map((status) => [status, 0])) as Record<
    ConnectionStatus,
    number
  >;
  for (const { status } of connections) counts[status] += 1;
  return counts;
}

/** Os instantes informados, do mais antigo ao mais novo (ISO em UTC ordena como texto). */
function knownInstants(instants: Array<string | null>): string[] {
  return instants.filter((instant) => instant !== null).sort();
}
