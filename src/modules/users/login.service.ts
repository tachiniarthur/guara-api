import { Injectable, Logger } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { type RateLimit, RateLimiter } from "@/common/http";
import { CryptoService } from "@/infra/crypto";
import { Database } from "@/infra/database";
import { AuthSignInClient, isUpstreamError } from "@/integrations";
import { isValidCpf, onlyDigits } from "@/shared/cpf";
import type { LoginRequest, LoginResponse } from "@/shared/schemas";
import { CPF_HASH_CONTEXT } from "./cpf-hash";
import { UsersRepository } from "./users.repository";

/** Tentativas por IP (qualquer conta): barra quem testa senhas de várias contas. */
const BY_IP: RateLimit = { name: "login-ip", max: 20, windowMs: 60_000 };
/** Tentativas na mesma conta vindas do mesmo IP. */
const BY_IDENTIFIER_AND_IP: RateLimit = { name: "login-id-ip", max: 6, windowMs: 5 * 60_000 };
/**
 * Tentativas na mesma conta, de qualquer IP. Bem acima do limite por IP: com os dois iguais, seis
 * senhas erradas de um estranho impediriam a dona da conta de entrar.
 */
const BY_IDENTIFIER: RateLimit = { name: "login-id", max: 30, windowMs: 5 * 60_000 };

/** Um e-mail que nunca existe: quando o CPF não tem conta, o login falha do mesmo jeito e no mesmo tempo. */
const NO_ACCOUNT_EMAIL = "sem-conta@invalid.guara.app";

/**
 * Login por e-mail ou CPF com senha. O Supabase Auth só entende e-mail, então a API acha o
 * e-mail do CPF (função `login_email_by_cpf`), faz o login nele e devolve a sessão: o e-mail
 * nunca vai para o app. Todo erro de credencial é o mesmo (`INVALID_CREDENTIALS`), com o mesmo
 * tempo de resposta, para a rota não servir para descobrir quem tem conta.
 */
@Injectable()
export class LoginService {
  private readonly logger = new Logger(LoginService.name);

  constructor(
    private readonly authSignIn: AuthSignInClient,
    private readonly database: Database,
    private readonly users: UsersRepository,
    private readonly crypto: CryptoService,
    private readonly limiter: RateLimiter,
  ) {}

  async login({ identifier, password }: LoginRequest, ip: string): Promise<LoginResponse> {
    const target = this.parse(identifier);
    await this.limiter.hit(BY_IP, ip);
    const account = this.crypto.blindIndex(target.key, "login-attempt");
    await this.limiter.hit(BY_IDENTIFIER_AND_IP, `${account}:${ip}`);
    await this.limiter.hit(BY_IDENTIFIER, account);

    const email = target.kind === "email" ? target.email : await this.emailByCpf(target.cpf);
    return this.signIn(email ?? NO_ACCOUNT_EMAIL, password);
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

  private emailByCpf(cpf: string): Promise<string | null> {
    const hash = this.crypto.blindIndex(cpf, CPF_HASH_CONTEXT);
    return this.database.asApi((tx) => this.users.findLoginEmailByCpf(tx, hash));
  }

  private async signIn(email: string, password: string): Promise<LoginResponse> {
    try {
      const session = await this.authSignIn.signInWithPassword(email, password);
      if (!session) throw AppException.invalidCredentials();
      return session;
    } catch (error) {
      if (isUpstreamError(error, "rate_limited")) throw AppException.rateLimited();
      if (!isUpstreamError(error)) throw error;
      // `invalid_api_key` aqui é a SUPABASE_SERVICE_ROLE_KEY errada no deploy.
      this.logger.error({ err: error }, "Supabase Auth falhou no login");
      throw AppException.upstreamUnavailable("Não conseguimos entrar agora. Tente de novo.");
    }
  }
}
