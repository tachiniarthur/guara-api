import { Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, isNotNull, lte, ne } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";
import type { ConnectionStatus, ConsentState } from "@/shared/connections";

const { bankConnections } = schema;

export type ConnectionRow = typeof bankConnections.$inferSelect;

/** Estados em que o consentimento ainda vale e pode vencer. */
const CONSENTED_STATUSES = ["active", "expiring"] satisfies ConnectionStatus[];

/** SQL das conexões. Recebe o executor de quem chama e filtra por `userId`, além do RLS. */
@Injectable()
export class ConnectionsRepository {
  /** As conexões que não foram revogadas, na ordem em que foram criadas. */
  listNotRevoked(db: DbExecutor, userId: string): Promise<ConnectionRow[]> {
    return db
      .select()
      .from(bankConnections)
      .where(and(eq(bankConnections.userId, userId), ne(bankConnections.status, "revoked")))
      .orderBy(asc(bankConnections.createdAt), asc(bankConnections.institutionName));
  }

  /** De todos os usuários (só no worker): consentimentos que vencem até `until`. */
  listConsentsExpiringUntil(db: DbExecutor, until: Date): Promise<ConnectionRow[]> {
    return db
      .select()
      .from(bankConnections)
      .where(
        and(
          inArray(bankConnections.status, CONSENTED_STATUSES),
          isNotNull(bankConnections.consentExpiresAt),
          lte(bankConnections.consentExpiresAt, until),
        ),
      );
  }

  /**
   * Muda o estado do consentimento lido em `row`. `false` se a conexão foi revogada ou renovada
   * desde a leitura.
   */
  async updateConsentState(
    db: DbExecutor,
    row: Pick<ConnectionRow, "id" | "userId"> & { consentExpiresAt: Date },
    state: ConsentState,
  ): Promise<boolean> {
    const updated = await db
      .update(bankConnections)
      .set({ status: state })
      .where(
        and(
          eq(bankConnections.id, row.id),
          eq(bankConnections.userId, row.userId),
          inArray(bankConnections.status, CONSENTED_STATUSES),
          // Comparado como o driver leu: o `Date` não guarda os microssegundos.
          lte(bankConnections.consentExpiresAt, new Date(row.consentExpiresAt.getTime() + 1)),
        ),
      )
      .returning({ id: bankConnections.id });
    return updated.length > 0;
  }
}
