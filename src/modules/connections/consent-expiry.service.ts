import { Injectable, Logger } from "@nestjs/common";
import { and, eq, inArray, isNotNull, lte } from "drizzle-orm";
import { ServiceDatabase, schema } from "@/infra/database";
import { Notifier } from "@/modules/notifications/notifier.service";
import { CONSENT_WARNING_DAYS, consentState, daysUntil } from "@/shared/connections";
import { dayKeyInSaoPaulo } from "@/shared/dates";

const { bankConnections } = schema;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ConsentCheckResult {
  checked: number;
  expiring: number;
  expired: number;
}

/**
 * Job `check-consent-expiry` (E11): passa pelas conexões ativas com consentimento vencendo nos
 * próximos 7 dias (ou já vencido), muda o status para `expiring` ou `expired` e avisa uma vez
 * por vencimento (`dedupeKey` com a conexão e o dia). Renovar (E01) grava o novo vencimento e
 * volta a `active`, e o próximo vencimento avisa de novo.
 */
@Injectable()
export class ConsentExpiryService {
  private readonly logger = new Logger(ConsentExpiryService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly notifier: Notifier,
  ) {}

  async run(now = new Date()): Promise<ConsentCheckResult> {
    // Folga de um dia: o corte em dias de São Paulo não perde o 7º dia.
    const until = new Date(now.getTime() + (CONSENT_WARNING_DAYS + 1) * DAY_MS);
    const rows = await this.serviceDb.db
      .select({
        id: bankConnections.id,
        userId: bankConnections.userId,
        institutionName: bankConnections.institutionName,
        status: bankConnections.status,
        consentExpiresAt: bankConnections.consentExpiresAt,
      })
      .from(bankConnections)
      .where(
        and(
          inArray(bankConnections.status, ["active", "expiring"]),
          isNotNull(bankConnections.consentExpiresAt),
          lte(bankConnections.consentExpiresAt, until),
        ),
      );
    const result: ConsentCheckResult = { checked: rows.length, expiring: 0, expired: 0 };
    for (const row of rows) {
      const expiresAt = row.consentExpiresAt!;
      const state = consentState(expiresAt, now);
      if (state === "active") continue;
      const expiresOn = dayKeyInSaoPaulo(expiresAt);
      await this.serviceDb.db.transaction(async (tx) => {
        await tx
          .update(bankConnections)
          .set({ status: state })
          .where(and(eq(bankConnections.id, row.id), eq(bankConnections.userId, row.userId)));
        await this.notifier.notify(tx, row.userId, {
          type: state === "expired" ? "consent_expired" : "consent_expiring",
          data: {
            connectionId: row.id,
            institutionName: row.institutionName,
            expiresOn,
            daysLeft: Math.max(daysUntil(expiresAt, now), 0),
          },
          dedupeKey: `consent-${state}-${row.id}-${expiresOn}`,
        });
      });
      result[state] += 1;
    }
    this.logger.log(result, "consentimentos conferidos");
    return result;
  }
}
