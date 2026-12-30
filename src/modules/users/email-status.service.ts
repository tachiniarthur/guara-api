import { Injectable } from "@nestjs/common";
import { type RateLimit, RateLimiter } from "@/common/http";
import { CryptoService } from "@/infra/crypto";
import { Database } from "@/infra/database";
import type { EmailStatusRequest, EmailStatusResponse } from "@/shared/schemas";
import { CPF_HASH_CONTEXT } from "./cpf-hash";
import { UsersRepository } from "./users.repository";

/** Pedidos por IP numa janela: a rota é pública e não pode virar lista de e-mails cadastrados. */
const BY_IP: RateLimit = { name: "email-status-ip", max: 10, windowMs: 60_000 };
/** Consultas do mesmo e-mail ou CPF, de qualquer IP: folga para quem erra, não para varredura. */
const BY_EMAIL: RateLimit = { name: "email-status-email", max: 10, windowMs: 5 * 60_000 };
const BY_CPF: RateLimit = { name: "email-status-cpf", max: 10, windowMs: 5 * 60_000 };

type Provider = EmailStatusResponse["providers"][number];
const KNOWN_PROVIDERS: readonly string[] = ["email", "google", "apple"] satisfies Provider[];
const isKnownProvider = (provider: string): provider is Provider =>
  KNOWN_PROVIDERS.includes(provider);

/**
 * Se um e-mail (e, opcionalmente, um CPF) já tem conta, por quais meios e se ela tem senha. Rota
 * pública, com limite por IP, por e-mail e por CPF.
 */
@Injectable()
export class EmailStatusService {
  constructor(
    private readonly database: Database,
    private readonly users: UsersRepository,
    private readonly crypto: CryptoService,
    private readonly limiter: RateLimiter,
  ) {}

  async check({ email, cpf }: EmailStatusRequest, ip: string): Promise<EmailStatusResponse> {
    await this.limiter.hit(BY_IP, ip);
    await this.limiter.hit(BY_EMAIL, this.crypto.blindIndex(email.toLowerCase(), "email-status"));
    const cpfHash = cpf ? this.crypto.blindIndex(cpf, CPF_HASH_CONTEXT) : null;
    if (cpfHash) await this.limiter.hit(BY_CPF, cpfHash);

    const { account, cpfRegistered } = await this.database.asApi(async (tx) => ({
      account: await this.users.findEmailAccount(tx, email),
      cpfRegistered: cpfHash !== null && (await this.users.isCpfRegistered(tx, cpfHash)),
    }));
    const providers = account.providers.filter(isKnownProvider);
    const exists = providers.length > 0;
    return { exists, providers, hasPassword: exists && account.hasPassword, cpfRegistered };
  }
}
