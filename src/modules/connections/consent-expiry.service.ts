import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { Notifier } from "@/modules/notifications/notifier.service";
import { CONSENT_WARNING_DAYS, consentState, daysUntil } from "@/shared/connections";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { type ConnectionRow, ConnectionsRepository } from "./connections.repository";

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
    private readonly repository: ConnectionsRepository,
    private readonly notifier: Notifier,
  ) {}

  /** Uma conexão com erro não impede as outras; no fim, o job falha para a fila tentar de novo. */
  async run(now = new Date()): Promise<ConsentCheckResult> {
    // Folga de um dia: o corte em dias de São Paulo não perde o 7º dia.
    const until = new Date(now.getTime() + (CONSENT_WARNING_DAYS + 1) * DAY_MS);
    const rows = await this.repository.listConsentsExpiringUntil(this.serviceDb.db, until);
    const result: ConsentCheckResult = { checked: rows.length, expiring: 0, expired: 0 };
    const failures: unknown[] = [];
    for (const row of rows) {
      try {
        const state = await this.checkConsent(row, now);
        if (state) result[state] += 1;
      } catch (error) {
        this.logger.error({ connectionId: row.id, err: error }, "falha ao conferir consentimento");
        failures.push(error);
      }
    }
    this.logger.log(result, "consentimentos conferidos");
    if (failures.length > 0) {
      throw new AggregateError(failures, `${failures.length} consentimentos não conferidos`);
    }
    return result;
  }

  /** Atualiza e avisa uma conexão; `null` se nada mudou. */
  private async checkConsent(
    row: ConnectionRow,
    now: Date,
  ): Promise<"expiring" | "expired" | null> {
    const expiresAt = row.consentExpiresAt;
    if (!expiresAt) return null;
    const state = consentState(expiresAt, now);
    if (state === "active") return null;
    const expiresOn = dayKeyInSaoPaulo(expiresAt);
    return this.serviceDb.db.transaction(async (tx) => {
      const consent = { id: row.id, userId: row.userId, consentExpiresAt: expiresAt };
      if (!(await this.repository.updateConsentState(tx, consent, state))) return null;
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
      return state;
    });
  }
}
