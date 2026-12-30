import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import {
  type FetchFn,
  HTTP_FETCH,
  UpstreamError,
  fetchUpstream,
  upstreamStatusError,
} from "../http";

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  /** Segundos até o token de acesso vencer. */
  expiresIn: number;
}

/** Entrada com e-mail e senha no Supabase Auth, feita pela API (login por e-mail ou CPF). */
export abstract class AuthSignInClient {
  /** A sessão, ou `null` quando o Auth recusa as credenciais, seja qual for o motivo. */
  abstract signInWithPassword(email: string, password: string): Promise<AuthSession | null>;
}

const SERVICE = "supabase-auth";
const DEFAULT_EXPIRES_IN_SECONDS = 3_600;

interface GoTrueSession {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

@Injectable()
export class SupabaseAuthSignInClient extends AuthSignInClient {
  private readonly url: string;
  private readonly apiKey: string;

  constructor(
    config: AppConfig,
    @Inject(HTTP_FETCH) private readonly fetchFn: FetchFn,
  ) {
    super();
    const baseUrl = config.get("SUPABASE_URL").replace(/\/$/, "");
    this.url = `${baseUrl}/auth/v1/token?grant_type=password`;
    this.apiKey = config.get("SUPABASE_SERVICE_ROLE_KEY");
  }

  async signInWithPassword(email: string, password: string): Promise<AuthSession | null> {
    const response = await fetchUpstream(this.fetchFn, SERVICE, this.url, {
      method: "POST",
      headers: { apikey: this.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (response.status === 429 || response.status >= 500) {
      throw upstreamStatusError(SERVICE, response.status);
    }
    if (await isApiKeyRejected(response)) {
      throw upstreamStatusError(SERVICE, response.status, { code: "invalid_api_key" });
    }
    // 400/401/422: senha errada, e-mail sem conta ou não confirmado.
    if (!response.ok) return null;

    const session = (await response.json().catch(() => null)) as GoTrueSession | null;
    if (!session?.access_token || !session.refresh_token) {
      throw new UpstreamError(SERVICE, "unavailable", response.status, "resposta sem sessão");
    }
    return {
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      expiresIn: session.expires_in ?? DEFAULT_EXPIRES_IN_SECONDS,
    };
  }
}

/**
 * O gateway do Supabase responde 401 com `sb-error-code: UNAUTHORIZED_INVALID_API_KEY` (e a
 * mensagem "Invalid API key") quando a chave não vale para o projeto. É erro de configuração:
 * sem esta checagem, todo login pareceria "senha incorreta".
 */
async function isApiKeyRejected(response: Response): Promise<boolean> {
  if (response.status !== 401 && response.status !== 403) return false;
  if (response.headers.get("sb-error-code")?.includes("API_KEY")) return true;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { message?: unknown } | null;
  return body?.message === "Invalid API key";
}
