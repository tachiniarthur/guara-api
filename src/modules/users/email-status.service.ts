import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { type RateLimit, RateLimiter } from "@/common/http";
import { CryptoService } from "@/infra/crypto";
import { Database } from "@/infra/database";
import type { EmailStatusRequest, EmailStatusResponse } from "@/shared/schemas";
import { CPF_HASH_CONTEXT } from "./cpf-hash";

/** Pedidos por IP numa janela: a rota é pública e não pode virar lista de e-mails cadastrados. */
const BY_IP: RateLimit = { name: "email-status-ip", max: 10, windowMs: 60_000 };
const KNOWN = new Set(["email", "google", "apple"]);

/**
 * Se um e-mail (e, opcionalmente, um CPF) já tem conta, por quais meios e se ela tem senha. Usa
 * `auth_email_providers` (migração 0027), `auth_email_has_password` (0030 e 0031) e `cpf_registered`
 * (0029), as únicas funções liberadas para a API olhar todas as contas. Limite simples por IP.
 */
@Injectable()
export class EmailStatusService {
  constructor(
    private readonly database: Database,
    private readonly crypto: CryptoService,
    private readonly limiter: RateLimiter,
  ) {}

  async check({ email, cpf }: EmailStatusRequest, ip: string): Promise<EmailStatusResponse> {
    await this.limiter.hit(BY_IP, ip);
    const cpfHash = cpf ? this.crypto.blindIndex(cpf, CPF_HASH_CONTEXT) : null;
    const { providers, hasPassword, cpfRegistered } = await this.database.asApi(async (tx) => {
      const rows = await tx.execute<{ providers: string[]; has_password: boolean }>(
        sql`select public.auth_email_providers(${email}) as providers,
          public.auth_email_has_password(${email}) as has_password`,
      );
      const taken = cpfHash
        ? await tx.execute<{ taken: boolean }>(
            sql`select public.cpf_registered(${cpfHash}) as taken`,
          )
        : null;
      return {
        providers: rows[0]?.providers ?? [],
        hasPassword: rows[0]?.has_password === true,
        cpfRegistered: taken?.[0]?.taken === true,
      };
    });
    const known = providers.filter((p) => KNOWN.has(p)) as Array<
      EmailStatusResponse["providers"][number]
    >;
    const exists = known.length > 0;
    return { exists, providers: known, hasPassword: exists && hasPassword, cpfRegistered };
  }
}
