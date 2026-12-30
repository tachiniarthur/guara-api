import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { SignJWT, errors } from "jose";
import { AppException, ErrorCode } from "@/common/errors";
import type { AuthenticatedRequest } from "./auth-user";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { IS_PUBLIC_KEY } from "./public.decorator";
import { TEST_AUDIENCE, TEST_ISSUER, createTestAuth } from "./testing";
import { TokenVerifier } from "./token-verifier";

const USER_ID = "8f9b6c1e-2d3a-4b5c-9d8e-7f6a5b4c3d2e";

function contextFor(request: Partial<AuthenticatedRequest>, isPublic = false) {
  const reflector = new Reflector();
  jest
    .spyOn(reflector, "getAllAndOverride")
    .mockImplementation((key) => (key === IS_PUBLIC_KEY ? isPublic : undefined));
  const context = {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { reflector, context };
}

async function expectUnauthorized(promise: Promise<unknown>) {
  await expect(promise).rejects.toBeInstanceOf(AppException);
  await promise.catch((error: AppException) => expect(error.code).toBe(ErrorCode.UNAUTHORIZED));
}

describe("JwtAuthGuard", () => {
  let auth: Awaited<ReturnType<typeof createTestAuth>>;

  beforeAll(async () => {
    auth = await createTestAuth();
  });

  function guardFor(request: Partial<AuthenticatedRequest>, isPublic = false) {
    const { reflector, context } = contextFor(request, isPublic);
    return { guard: new JwtAuthGuard(reflector, auth.verifier), context };
  }

  it("aceita token válido e coloca o usuário na requisição", async () => {
    const token = await auth.sign({ sub: USER_ID, email: "ana@guara.app" });
    const request: Partial<AuthenticatedRequest> = {
      headers: { authorization: `Bearer ${token}` },
    };
    const { guard, context } = guardFor(request);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toMatchObject({
      userId: USER_ID,
      email: "ana@guara.app",
      role: "authenticated",
    });
  });

  it("libera rotas @Public() sem token", async () => {
    const { guard, context } = guardFor({ headers: {} }, true);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it.each([
    ["sem header", {}],
    ["esquema errado", { authorization: "Basic abc" }],
    ["bearer vazio", { authorization: "Bearer " }],
    ["lixo", { authorization: "Bearer nao-e-jwt" }],
  ])("recusa %s", async (_label, headers) => {
    const { guard, context } = guardFor({ headers });
    await expectUnauthorized(guard.canActivate(context));
  });

  it("recusa token expirado", async () => {
    const token = await auth.sign({ sub: USER_ID }, { expiresIn: "-1m" });
    const { guard, context } = guardFor({ headers: { authorization: `Bearer ${token}` } });
    await expectUnauthorized(guard.canActivate(context));
  });

  it("recusa emissor ou audiência diferentes", async () => {
    for (const options of [{ issuer: "https://outro.supabase.co/auth/v1" }, { audience: "anon" }]) {
      const token = await auth.sign({ sub: USER_ID }, options);
      const { guard, context } = guardFor({ headers: { authorization: `Bearer ${token}` } });
      await expectUnauthorized(guard.canActivate(context));
    }
  });

  it("recusa token sem usuário (anon key) ou com role diferente", async () => {
    for (const claims of [
      { role: "anon" },
      { sub: USER_ID, role: "service_role" },
      { sub: "nao-uuid" },
    ]) {
      const token = await auth.sign(claims);
      const { guard, context } = guardFor({ headers: { authorization: `Bearer ${token}` } });
      await expectUnauthorized(guard.canActivate(context));
    }
  });

  it("recusa token assinado por outra chave", async () => {
    const other = await createTestAuth();
    const token = await other.sign({ sub: USER_ID });
    const { guard, context } = guardFor({ headers: { authorization: `Bearer ${token}` } });
    await expectUnauthorized(guard.canActivate(context));
  });

  it("recusa troca de algoritmo para HS256 (alg confusion)", async () => {
    const token = await new SignJWT({ sub: USER_ID, role: "authenticated" })
      .setProtectedHeader({ alg: "HS256", kid: "test-key" })
      .setIssuer(TEST_ISSUER)
      .setAudience(TEST_AUDIENCE)
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("qualquer-secret-com-tamanho-suficiente"));
    const { guard, context } = guardFor({ headers: { authorization: `Bearer ${token}` } });
    await expectUnauthorized(guard.canActivate(context));
  });
});

describe("TokenVerifier (chaves do Supabase fora do ar)", () => {
  it.each([
    ["sem rede", new TypeError("fetch failed")],
    ["tempo esgotado", new errors.JWKSTimeout()],
    ["resposta que não é a lista de chaves", new errors.JWKSInvalid()],
  ])("%s: 503, porque o token pode ser válido", async (_label, failure) => {
    const verifier = new TokenVerifier({
      key: () => Promise.reject(failure),
      algorithms: ["ES256"],
      issuer: TEST_ISSUER,
      audience: TEST_AUDIENCE,
    });
    const auth = await createTestAuth();
    const token = await auth.sign({ sub: USER_ID });
    await expect(verifier.verify(token)).rejects.toMatchObject({
      code: ErrorCode.UPSTREAM_UNAVAILABLE,
    });
  });
});

describe("TokenVerifier (secret legado)", () => {
  it("valida HS256 quando configurado por secret", async () => {
    const secret = new TextEncoder().encode("super-secret-jwt-token-with-at-least-32-characters");
    const verifier = new TokenVerifier({
      key: secret,
      algorithms: ["HS256"],
      issuer: TEST_ISSUER,
      audience: TEST_AUDIENCE,
    });
    const token = await new SignJWT({ sub: USER_ID, role: "authenticated" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(TEST_ISSUER)
      .setAudience(TEST_AUDIENCE)
      .setExpirationTime("1h")
      .sign(secret);
    await expect(verifier.verify(token)).resolves.toMatchObject({ userId: USER_ID });
  });
});
