import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import type { EmailStatusResponse } from "@/shared/schemas";

/** Pedidos por IP numa janela: a rota é pública e não pode virar lista de e-mails cadastrados. */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const KNOWN = new Set(["email", "google", "apple"]);

/**
 * Se um e-mail já tem conta e por quais meios. Usa `auth_email_providers` (migração 0027), a
 * única função do schema auth liberada para a API. Limite simples por IP, na memória do
 * processo (uma instância hoje; com mais de uma, trocar por Redis).
 */
@Injectable()
export class EmailStatusService {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly database: Database) {}

  async check(email: string, ip: string, now = Date.now()): Promise<EmailStatusResponse> {
    this.limit(ip, now);
    const rows = await this.database.asApi((tx) =>
      tx.execute<{ providers: string[] }>(
        sql`select public.auth_email_providers(${email}) as providers`,
      ),
    );
    const providers = (rows[0]?.providers ?? []).filter((p) => KNOWN.has(p)) as Array<
      EmailStatusResponse["providers"][number]
    >;
    return { exists: providers.length > 0, providers };
  }

  private limit(ip: string, now: number) {
    const entry = this.hits.get(ip);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
      // Limpa janelas vencidas de vez em quando (o mapa não cresce sem fim).
      if (this.hits.size > 10_000) {
        for (const [key, value] of this.hits) if (value.resetAt <= now) this.hits.delete(key);
      }
      return;
    }
    entry.count += 1;
    if (entry.count > MAX_PER_WINDOW) throw AppException.rateLimited();
  }
}
