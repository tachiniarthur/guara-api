import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { WindowLimiter } from "@/common/http";
import { CryptoService } from "@/infra/crypto";
import { Database } from "@/infra/database";
import type { EmailStatusRequest, EmailStatusResponse } from "@/shared/schemas";
import { CPF_HASH_CONTEXT } from "./cpf-hash";

/** Pedidos por IP numa janela: a rota é pública e não pode virar lista de e-mails cadastrados. */
const limiter = () => new WindowLimiter(10, 60_000);
const KNOWN = new Set(["email", "google", "apple"]);

/**
 * Se um e-mail (e, opcionalmente, um CPF) já tem conta e por quais meios. Usa
 * `auth_email_providers` (migração 0027) e `cpf_registered` (0029), as únicas funções liberadas
 * para a API olhar todas as contas. Limite simples por IP.
 */
@Injectable()
export class EmailStatusService {
  private readonly window = limiter();

  constructor(
    private readonly database: Database,
    private readonly crypto: CryptoService,
  ) {}

  async check(
    { email, cpf }: EmailStatusRequest,
    ip: string,
    now = Date.now(),
  ): Promise<EmailStatusResponse> {
    this.window.hit(ip, now);
    const cpfHash = cpf ? this.crypto.blindIndex(cpf, CPF_HASH_CONTEXT) : null;
    const { providers, cpfRegistered } = await this.database.asApi(async (tx) => {
      const rows = await tx.execute<{ providers: string[] }>(
        sql`select public.auth_email_providers(${email}) as providers`,
      );
      const taken = cpfHash
        ? await tx.execute<{ taken: boolean }>(
            sql`select public.cpf_registered(${cpfHash}) as taken`,
          )
        : null;
      return { providers: rows[0]?.providers ?? [], cpfRegistered: taken?.[0]?.taken === true };
    });
    const known = providers.filter((p) => KNOWN.has(p)) as Array<
      EmailStatusResponse["providers"][number]
    >;
    return { exists: known.length > 0, providers: known, cpfRegistered };
  }
}
