import { ErrorCode } from "@/common/errors";
import { memoryRateLimiter } from "@/common/http/testing";
import { CryptoService } from "@/infra/crypto";
import type { Database } from "@/infra/database";
import { type AuthSession, UpstreamError } from "@/integrations";
import { LoginService } from "./login.service";
import type { UsersRepository } from "./users.repository";

const crypto = new CryptoService({ get: () => Buffer.alloc(32, 5).toString("base64") } as never);
const session: AuthSession = { accessToken: "access", refreshToken: "refresh", expiresIn: 3600 };

function setup(emailForCpf: string | null = "ana@exemplo.com") {
  const users = { findLoginEmailByCpf: jest.fn().mockResolvedValue(emailForCpf) };
  const database = {
    asApi: (fn: (tx: unknown) => Promise<unknown>) => fn({}),
  } as unknown as Database;
  const signIn = jest
    .fn<Promise<AuthSession | null>, [string, string]>()
    .mockResolvedValue(session);
  const { limiter, clock } = memoryRateLimiter();
  const service = new LoginService(
    { signInWithPassword: signIn },
    database,
    users as unknown as UsersRepository,
    crypto,
    limiter,
  );
  return { service, users, signIn, clock };
}

describe("LoginService", () => {
  it("entra com e-mail e senha e devolve a sessão", async () => {
    const { service, users, signIn } = setup();
    await expect(
      service.login({ identifier: "Ana@Exemplo.com", password: "segredo123" }, "1.1.1.1"),
    ).resolves.toEqual(session);
    expect(signIn).toHaveBeenCalledWith("ana@exemplo.com", "segredo123");
    expect(users.findLoginEmailByCpf).not.toHaveBeenCalled();
  });

  it("entra com CPF (com ou sem máscara) pelo e-mail da conta", async () => {
    const { service, users, signIn } = setup();
    await service.login({ identifier: "529.982.247-25", password: "segredo123" }, "2.2.2.2");
    expect(users.findLoginEmailByCpf).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledWith("ana@exemplo.com", "segredo123");
  });

  it("CPF sem conta falha como senha errada, ainda chamando o Supabase (mesmo tempo)", async () => {
    const { service, signIn } = setup(null);
    signIn.mockResolvedValue(null);
    await expect(
      service.login({ identifier: "52998224725", password: "x" }, "3.3.3.3"),
    ).rejects.toMatchObject({ code: ErrorCode.INVALID_CREDENTIALS });
    expect(signIn).toHaveBeenCalledWith("sem-conta@invalid.guara.app", "x");
  });

  it("CPF inválido nem chega ao banco nem ao Supabase", async () => {
    const { service, users, signIn } = setup();
    await expect(
      service.login({ identifier: "111.111.111-11", password: "x" }, "4.4.4.4"),
    ).rejects.toMatchObject({ code: ErrorCode.INVALID_CREDENTIALS });
    expect(users.findLoginEmailByCpf).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
  });

  it.each([
    ["fora do ar", "unavailable", ErrorCode.UPSTREAM_UNAVAILABLE],
    ["chave da API recusada", "auth", ErrorCode.UPSTREAM_UNAVAILABLE],
    ["limite do Supabase", "rate_limited", ErrorCode.RATE_LIMITED],
  ] as const)("%s não vira senha errada", async (_label, kind, code) => {
    const { service, signIn } = setup();
    signIn.mockRejectedValue(new UpstreamError("supabase-auth", kind, null, "x"));
    await expect(
      service.login({ identifier: "ana@exemplo.com", password: "x" }, "6.6.6.6"),
    ).rejects.toMatchObject({ code });
  });

  it("limita a 6 tentativas em 5 minutos na mesma conta e IP, sem travar a conta para os outros", async () => {
    const { service, signIn, clock } = setup();
    signIn.mockResolvedValue(null);
    const login = (identifier: string, ip: string) =>
      service.login({ identifier, password: "x" }, ip);
    const refused = { code: ErrorCode.INVALID_CREDENTIALS };
    for (let i = 0; i < 6; i += 1) {
      await expect(login("ana@exemplo.com", "7.7.7.7")).rejects.toMatchObject(refused);
    }
    clock.now = 1_000;
    await expect(login("ana@exemplo.com", "7.7.7.7")).rejects.toMatchObject({
      code: ErrorCode.RATE_LIMITED,
    });
    // A dona da conta, em outra rede, continua entrando; e outra conta passa no mesmo IP.
    await expect(login("ana@exemplo.com", "9.9.9.9")).rejects.toMatchObject(refused);
    await expect(login("bia@exemplo.com", "7.7.7.7")).rejects.toMatchObject(refused);
    clock.now = 400_000;
    await expect(login("ana@exemplo.com", "7.7.7.7")).rejects.toMatchObject(refused);
  });

  it("limita a 30 tentativas em 5 minutos na mesma conta, somando todos os IPs", async () => {
    const { service, signIn } = setup();
    signIn.mockResolvedValue(null);
    const login = (ip: string) =>
      service.login({ identifier: "ana@exemplo.com", password: "x" }, ip);
    for (let i = 0; i < 30; i += 1) {
      await expect(login(`7.7.7.${i}`)).rejects.toMatchObject({
        code: ErrorCode.INVALID_CREDENTIALS,
      });
    }
    await expect(login("7.7.7.99")).rejects.toMatchObject({ code: ErrorCode.RATE_LIMITED });
  });

  it("limita a 20 tentativas por minuto do mesmo IP, em contas diferentes", async () => {
    const { service, signIn } = setup();
    signIn.mockResolvedValue(null);
    for (let i = 0; i < 20; i += 1) {
      await expect(
        service.login({ identifier: `conta${i}@exemplo.com`, password: "x" }, "8.8.8.8"),
      ).rejects.toMatchObject({ code: ErrorCode.INVALID_CREDENTIALS });
    }
    await expect(
      service.login({ identifier: "outra@exemplo.com", password: "x" }, "8.8.8.8"),
    ).rejects.toMatchObject({ code: ErrorCode.RATE_LIMITED });
  });
});
