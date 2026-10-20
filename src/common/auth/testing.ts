import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { TokenVerifier } from "./token-verifier";

export const TEST_ISSUER = "http://127.0.0.1:54321/auth/v1";
export const TEST_AUDIENCE = "authenticated";

/**
 * Par de chaves ES256 gerado na hora, para testes. Devolve um TokenVerifier real (mesmo código
 * de produção, com JWKS local) e uma função que assina tokens no formato do Supabase.
 */
export async function createTestAuth() {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "ES256" };
  const verifier = new TokenVerifier({
    key: createLocalJWKSet({ keys: [jwk] }),
    algorithms: ["ES256"],
    issuer: TEST_ISSUER,
    audience: TEST_AUDIENCE,
  });

  async function sign(
    claims: Record<string, unknown> & { sub?: string },
    options: { expiresIn?: string; issuer?: string; audience?: string } = {},
  ): Promise<string> {
    return new SignJWT({ role: "authenticated", ...claims })
      .setProtectedHeader({ alg: "ES256", kid: "test-key" })
      .setIssuer(options.issuer ?? TEST_ISSUER)
      .setAudience(options.audience ?? TEST_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(options.expiresIn ?? "1h")
      .sign(privateKey);
  }

  return { verifier, sign };
}
