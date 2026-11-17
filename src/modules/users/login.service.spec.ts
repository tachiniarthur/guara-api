import { ErrorCode } from "@/common/errors";
import { memoryRateLimiter } from "@/common/http/testing";
import { CryptoService } from "@/infra/crypto";
import type { Database } from "@/infra/database";
import type { AppConfig } from "@/config";
import { LoginService } from "./login.service";

const crypto = new CryptoService({ get: () => Buffer.alloc(32, 5).toString("base64") } as never);
const config = {
  get: (key: string) =>
    ({ SUPABASE_URL: "https://x.supabase.co/", SUPABASE_SERVICE_ROLE_KEY: "service" })[key],
} as unknown as AppConfig;

function setup(emailForCpf: string | null = "ana@exemplo.com") {
  const execute = jest.fn().mockResolvedValue([{ email: emailForCpf }]);
  const database = {
    asApi: jest.fn((fn: (tx: unknown) => Promise<unknown>) => fn({ execute })),
  } as unknown as Database;
  const { limiter, clock } = memoryRateLimiter();
  return { service: new LoginService(config, database, crypto, limiter), execute, clock };
}

const session = {
  access_token: "access",
  refresh_token: "refresh",
  expires_in: 3600,
  user: { email: "ana@exemplo.com" },
};
const reply = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("LoginService", () => {
  const fetchMock = jest.spyOn(globalThis, "fetch");
  afterEach(() => fetchMock.mockReset());
  afterAll(() => fetchMock.mockRestore());

  const sentEmail = () => JSON.parse(fetchMock.mock.calls[0]![1]!.body as string).email as string;

  it("entra com e-mail e senha e devolve a sessão", async () => {
    fetchMock.mockResolvedValue(reply(200, session));
    const { service, execute } = setup();
    await expect(
      service.login({ identifier: "Ana@Exemplo.com", password: "segredo123" }, "1.1.1.1"),
    ).resolves.toEqual({ accessToken: "access", refreshToken: "refresh", expiresIn: 3600 });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://x.supabase.co/auth/v1/token?grant_type=password",
    );
    expect(sentEmail()).toBe("ana@exemplo.com");
    expect(execute).not.toHaveBeenCalled();
  });

  it("entra com CPF (com ou sem máscara) pelo e-mail da conta", async () => {
    fetchMock.mockResolvedValue(reply(200, session));
    const { service, execute } = setup();
    await service.login({ identifier: "529.982.247-25", password: "segredo123" }, "2.2.2.2");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(sentEmail()).toBe("ana@exemplo.com");
  });

  it("CPF sem conta falha como senha errada, ainda chamando o Supabase (mesmo tempo)", async () => {
    fetchMock.mockResolvedValue(reply(400, { error_code: "invalid_credentials" }));
    const { service } = setup(null);
    await expect(
      service.login({ identifier: "52998224725", password: "x" }, "3.3.3.3"),
    ).rejects.toMatchObject({ code: ErrorCode.INVALID_CREDENTIALS });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentEmail()).toBe("sem-conta@invalid.guara.app");
  });

  it("CPF inválido nem chega ao banco nem ao Supabase", async () => {
    const { service, execute } = setup();
    await expect(
      service.login({ identifier: "111.111.111-11", password: "x" }, "4.4.4.4"),
    ).rejects.toMatchObject({ code: ErrorCode.INVALID_CREDENTIALS });
    expect(execute).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("senha errada e e-mail não confirmado dão a mesma resposta", async () => {
    const { service } = setup();
    for (const status of [400, 401, 422]) {
      fetchMock.mockResolvedValueOnce(reply(status, { error_code: "invalid_credentials" }));
      await expect(
        service.login({ identifier: "ana@exemplo.com", password: "x" }, `5.5.5.${status}`),
      ).rejects.toMatchObject({ code: ErrorCode.INVALID_CREDENTIALS });
    }
  });

  it("chave da API recusada pelo gateway vira UPSTREAM_UNAVAILABLE, não senha errada", async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Invalid API key" }), {
        status: 401,
        headers: {
          "content-type": "application/json",
          "sb-error-code": "UNAUTHORIZED_INVALID_API_KEY",
        },
      }),
    );
    await expect(
      service.login({ identifier: "ana@exemplo.com", password: "x" }, "7.7.7.7"),
    ).rejects.toMatchObject({ code: ErrorCode.UPSTREAM_UNAVAILABLE });
    fetchMock.mockResolvedValueOnce(reply(401, { message: "Invalid API key" }));
    await expect(
      service.login({ identifier: "ana@exemplo.com", password: "x" }, "7.7.7.8"),
    ).rejects.toMatchObject({ code: ErrorCode.UPSTREAM_UNAVAILABLE });
  });

  it("Supabase fora do ar vira UPSTREAM_UNAVAILABLE, não credencial errada", async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(reply(503));
    await expect(
      service.login({ identifier: "ana@exemplo.com", password: "x" }, "6.6.6.6"),
    ).rejects.toMatchObject({ code: ErrorCode.UPSTREAM_UNAVAILABLE });
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    await expect(
      service.login({ identifier: "ana@exemplo.com", password: "x" }, "6.6.6.7"),
    ).rejects.toMatchObject({ code: ErrorCode.UPSTREAM_UNAVAILABLE });
  });

  it("limita tentativas por identificador (6 em 5 minutos) e por IP", async () => {
    fetchMock.mockResolvedValue(reply(400));
    const { service, clock } = setup();
    const login = (identifier: string, ip: string) =>
      service.login({ identifier, password: "x" }, ip);
    for (let i = 0; i < 6; i += 1) {
      await expect(login("ana@exemplo.com", `7.7.7.${i}`)).rejects.toMatchObject({
        code: ErrorCode.INVALID_CREDENTIALS,
      });
    }
    clock.now = 1_000;
    await expect(login("ana@exemplo.com", "7.7.7.99")).rejects.toMatchObject({
      code: ErrorCode.RATE_LIMITED,
    });
    // Outro identificador passa; e a janela seguinte também.
    await expect(login("bia@exemplo.com", "7.7.7.98")).rejects.toMatchObject({
      code: ErrorCode.INVALID_CREDENTIALS,
    });
    clock.now = 400_000;
    await expect(login("ana@exemplo.com", "7.7.7.97")).rejects.toMatchObject({
      code: ErrorCode.INVALID_CREDENTIALS,
    });
  });

  it("limita a 20 tentativas por minuto do mesmo IP, em contas diferentes", async () => {
    fetchMock.mockResolvedValue(reply(400));
    const { service } = setup();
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
