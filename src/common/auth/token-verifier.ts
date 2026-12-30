import { type JWTPayload, type JWTVerifyGetKey, createRemoteJWKSet, errors, jwtVerify } from "jose";
import { z } from "zod";
import { AppException } from "@/common/errors";
import type { AppConfig } from "@/config";
import type { AuthUser } from "./auth-user";

export class InvalidTokenError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "InvalidTokenError";
  }
}

export interface TokenVerifierOptions {
  /** JWKS remoto/local (chaves assimétricas) ou o secret legado em bytes. */
  key: JWTVerifyGetKey | Uint8Array;
  algorithms: string[];
  issuer: string;
  audience: string;
}

/** Falha ao buscar as chaves do Supabase, não um problema do token. */
const KEYS_UNAVAILABLE_CODES = new Set([
  errors.JWKSTimeout.code,
  errors.JWKSInvalid.code,
  // Resposta que não é 200 ou não é JSON.
  errors.JOSEError.code,
]);

/** 503 quando não deu para conferir (a sessão continua valendo); senão, token inválido. */
function toVerificationError(error: unknown): Error {
  // O `fetch` das chaves lança `TypeError` em falha de rede.
  if (error instanceof TypeError) return AppException.upstreamUnavailable();
  if (!(error instanceof errors.JOSEError)) {
    return error instanceof Error ? error : new Error(String(error));
  }
  if (KEYS_UNAVAILABLE_CODES.has(error.code)) return AppException.upstreamUnavailable();
  return new InvalidTokenError(error.code);
}

const claimsSchema = z.object({
  sub: z.uuid(),
  role: z.literal("authenticated"),
  email: z.string().optional(),
});

/**
 * Valida o access token emitido pelo Supabase Auth. A API não faz login: só confere assinatura,
 * emissor, audiência, expiração e se o token é de um usuário (role `authenticated`, com `sub`).
 * Tokens anônimos (anon key) e de serviço são recusados.
 */
export class TokenVerifier {
  constructor(private readonly options: TokenVerifierOptions) {}

  async verify(token: string): Promise<AuthUser> {
    let payload: JWTPayload;
    try {
      const { key, algorithms, issuer, audience } = this.options;
      const verifyOptions = { algorithms, issuer, audience, clockTolerance: 5 };
      ({ payload } =
        key instanceof Uint8Array
          ? await jwtVerify(token, key, verifyOptions)
          : await jwtVerify(token, key, verifyOptions));
    } catch (error) {
      throw toVerificationError(error);
    }

    const claims = claimsSchema.safeParse(payload);
    if (!claims.success) {
      throw new InvalidTokenError("ERR_CLAIMS_INVALID");
    }
    return {
      userId: claims.data.sub,
      email: claims.data.email ?? null,
      role: claims.data.role,
      claims: payload,
    };
  }

  /**
   * Monta o verificador a partir do `.env`.
   * - jwks (recomendado pelo Supabase): chaves assimétricas ES256/RS256 publicadas em
   *   `/auth/v1/.well-known/jwks.json`. O jose guarda as chaves em memória e busca de novo
   *   quando aparece um `kid` desconhecido (rotação de chave).
   * - secret: JWT secret legado (HS256), mantido só como alternativa.
   */
  static fromConfig(config: AppConfig): TokenVerifier {
    const issuer = config.get("SUPABASE_JWT_ISSUER");
    const audience = config.get("SUPABASE_JWT_AUDIENCE");

    if (config.get("SUPABASE_JWT_VERIFICATION") === "secret") {
      const secret = config.get("SUPABASE_JWT_SECRET") ?? "";
      return new TokenVerifier({
        key: new TextEncoder().encode(secret),
        algorithms: ["HS256"],
        issuer,
        audience,
      });
    }

    const jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), {
      cacheMaxAge: 10 * 60 * 1000,
      cooldownDuration: 30 * 1000,
    });
    return new TokenVerifier({ key: jwks, algorithms: ["ES256", "RS256"], issuer, audience });
  }
}
