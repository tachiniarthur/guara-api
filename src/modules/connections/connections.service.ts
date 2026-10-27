import { Injectable } from "@nestjs/common";
import { and, eq, ne } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { bankConnections } = schema;

export const CONNECTION_STATUSES = ["active", "expiring", "expired", "revoked", "error"] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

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
 * Contrato C1: resumo das conexões de Open Finance do usuário (o painel e o card "conecte seus
 * bancos" usam). Recebe o executor de quem chama (`withUser()` no HTTP, `ServiceDatabase` no
 * worker); filtra por `user_id` além do RLS. A E01 acrescenta o resto (conectar, revogar...).
 */
@Injectable()
export class ConnectionsService {
  /** Conexões não revogadas com o id no provedor (a exclusão de conta revoga na Malvo). */
  providerItems(
    db: DbExecutor,
    userId: string,
  ): Promise<Array<{ id: string; provider: string; providerItemId: string }>> {
    return db
      .select({
        id: bankConnections.id,
        provider: bankConnections.provider,
        providerItemId: bankConnections.providerItemId,
      })
      .from(bankConnections)
      .where(and(eq(bankConnections.userId, userId), ne(bankConnections.status, "revoked")));
  }

  async summary(db: DbExecutor, userId: string): Promise<ConnectionsSummary> {
    const rows = await db
      .select({
        status: bankConnections.status,
        consentExpiresAt: bankConnections.consentExpiresAt,
        lastSyncedAt: bankConnections.lastSyncedAt,
      })
      .from(bankConnections)
      .where(and(eq(bankConnections.userId, userId), ne(bankConnections.status, "revoked")));
    const byStatus = Object.fromEntries(CONNECTION_STATUSES.map((status) => [status, 0])) as Record<
      ConnectionStatus,
      number
    >;
    let nextExpiry: Date | null = null;
    let lastSync: Date | null = null;
    for (const row of rows) {
      byStatus[row.status as ConnectionStatus] += 1;
      if (row.consentExpiresAt && (!nextExpiry || row.consentExpiresAt < nextExpiry)) {
        nextExpiry = row.consentExpiresAt;
      }
      if (row.lastSyncedAt && (!lastSync || row.lastSyncedAt > lastSync))
        lastSync = row.lastSyncedAt;
    }
    return {
      connected: rows.length,
      byStatus,
      needsAttention: byStatus.expiring + byStatus.expired + byStatus.error,
      nextConsentExpiresAt: nextExpiry?.toISOString() ?? null,
      lastSyncedAt: lastSync?.toISOString() ?? null,
    };
  }
}
