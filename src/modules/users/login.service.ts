import { Injectable, Logger } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { AppConfig } from "@/config";
import { AppException } from "@/common/errors";
import { WindowLimiter } from "@/common/http";
import { CryptoService } from "@/infra/crypto";
import { Database } from "@/infra/database";
import { isValidCpf, onlyDigits } from "@/shared/cpf";
import type { LoginRequest, LoginResponse } from "@/shared/schemas";
import { CPF_HASH_CONTEXT } from "./cpf-hash";

/** Um e-mail que nunca existe: quando o CPF não tem conta, o login falha do mesmo jeito e no mesmo tempo. */
const NO_ACCOUNT_EMAIL = "sem-conta@invalid.guara.app";

interface GoTrueSession {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

/**
 * Login por e-mail ou CPF com senha. O Supabase Auth só entende e-mail, então a API acha o
 * e-mail do CPF (função `login_email_by_cpf`), faz o login nele e devolve a sessão: o e-mail
 * nunca vai para o app. Todo erro de credencial é o mesmo (`INVALID_CREDENTIALS`), com o mesmo
 * tempo de resposta, para a rota não servir para descobrir quem tem conta.
 */
@Injectable()
export class LoginService {
  private readonly logger = new Logger(LoginService.name);
  private readonly byIp = new WindowLimiter(20, 60_000);
  private readonly byIdentifier = new WindowLimiter(6, 5 * 60_000);

  constructor(
    private readonly config: AppConfig,
    private readonly database: Database,
    private readonly crypto: CryptoService,
  ) {}

  async login(
    { identifier, password }: LoginRequest,
    ip: string,
    now = Date.now(),
  ): Promise<LoginResponse> {
    const target = this.parse(identifier);
    this.byIp.hit(ip, now);
    this.byIdentifier.hit(this.crypto.blindIndex(target.key, "login-attempt"), now);

    const email = target.kind === "email" ? target.email : await this.emailByCpf(target.cpf);
    return this.passwordGrant(email ?? NO_ACCOUNT_EMAIL, password);
  }

  /** E-mail (tem `@`) ou CPF (11 dígitos válidos, com ou sem máscara). Outra coisa nunca entra. */
  private parse(identifier: string) {
    if (identifier.includes("@")) {
      const email = identifier.toLowerCase();
      return { kind: "email" as const, email, key: email };
    }
    const cpf = onlyDigits(identifier);
    if (!isValidCpf(cpf)) throw AppException.invalidCredentials();
    return { kind: "cpf" as const, cpf, key: cpf };
  }

  private async emailByCpf(cpf: string): Promise<string | null> {
    const hash = this.crypto.blindIndex(cpf, CPF_HASH_CONTEXT);
    const rows = await this.database.asApi((tx) =>
      tx.execute<{ email: string | null }>(sql`select public.login_email_by_cpf(${hash}) as email`),
    );
    return rows[0]?.email ?? null;
  }

  private async passwordGrant(email: string, password: string): Promise<LoginResponse> {
    const base = this.config.get("SUPABASE_URL").replace(/\/$/, "");
    const key = this.config.get("SUPABASE_SERVICE_ROLE_KEY");
    let response: Response;
    try {
      response = await fetch(`${base}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: key, "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      this.logger.error({ err: error }, "Supabase Auth não respondeu no login");
      throw AppException.upstreamUnavailable("Não conseguimos entrar agora. Tente de novo.");
    }

    if (response.status === 429) throw AppException.rateLimited();
    if (response.status >= 500) {
      this.logger.error({ status: response.status }, "Supabase Auth falhou no login");
      throw AppException.upstreamUnavailable("Não conseguimos entrar agora. Tente de novo.");
    }
    // 400/401/422: senha errada, e-mail sem conta ou não confirmado. Tudo vira a mesma resposta.
    if (!response.ok) throw AppException.invalidCredentials();

    const session = (await response.json()) as GoTrueSession;
    if (!session.access_token || !session.refresh_token) {
      throw AppException.upstreamUnavailable("Não conseguimos entrar agora. Tente de novo.");
    }
    return {
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      expiresIn: session.expires_in ?? 3600,
    };
  }
}
