import { ErrorCode } from "@/common/errors";
import { memoryRateLimiter } from "@/common/http/testing";
import type { Database } from "@/infra/database";
import { CryptoService } from "@/infra/crypto";
import { EmailStatusService } from "./email-status.service";
import type { UsersRepository } from "./users.repository";

const crypto = new CryptoService({ get: () => Buffer.alloc(32, 7).toString("base64") } as never);

function service(
  providers: string[],
  taken = false,
  hasPassword = false,
  rate = memoryRateLimiter(),
) {
  const users = {
    findEmailAccount: () => Promise.resolve({ providers, hasPassword }),
    isCpfRegistered: () => Promise.resolve(taken),
  } as unknown as UsersRepository;
  const database = {
    asApi: (fn: (tx: unknown) => Promise<unknown>) => fn({}),
  } as unknown as Database;
  return new EmailStatusService(database, users, crypto, rate.limiter);
}

const req = (email = "a@b.com", cpf?: string) => ({ email, ...(cpf ? { cpf } : {}) });

describe("EmailStatusService", () => {
  it("diz se o e-mail tem conta e por quais meios (só os conhecidos)", async () => {
    await expect(
      service(["email", "google"], false, true).check(req(), "1.1.1.1"),
    ).resolves.toEqual({
      exists: true,
      providers: ["email", "google"],
      hasPassword: true,
      cpfRegistered: false,
    });
    await expect(service(["phone"], false, true).check(req(), "1.1.1.1")).resolves.toEqual({
      exists: false,
      providers: [],
      hasPassword: false,
      cpfRegistered: false,
    });
    await expect(service([]).check(req(), "1.1.1.1")).resolves.toEqual({
      exists: false,
      providers: [],
      hasPassword: false,
      cpfRegistered: false,
    });
  });

  it("diz se a conta tem senha (a criada só com o código no e-mail não tem)", async () => {
    await expect(service(["email"], false, false).check(req(), "5.5.5.5")).resolves.toMatchObject({
      exists: true,
      hasPassword: false,
    });
  });

  it("diz se o CPF já tem conta (só quando ele vem no pedido)", async () => {
    await expect(
      service([], true).check(req("a@b.com", "52998224725"), "4.4.4.4"),
    ).resolves.toMatchObject({ cpfRegistered: true });
    await expect(service([], true).check(req(), "4.4.4.4")).resolves.toMatchObject({
      cpfRegistered: false,
    });
    await expect(
      service([], false).check(req("a@b.com", "52998224725"), "4.4.4.4"),
    ).resolves.toMatchObject({ cpfRegistered: false });
  });

  it("limita a 10 pedidos por minuto por IP", async () => {
    const rate = memoryRateLimiter();
    const svc = service([], false, false, rate);
    for (let i = 0; i < 10; i += 1) await svc.check(req(), "2.2.2.2");
    rate.clock.now = 1_000;
    await expect(svc.check(req(), "2.2.2.2")).rejects.toMatchObject({
      code: ErrorCode.RATE_LIMITED,
    });
    // Outro IP e a janela seguinte passam.
    await expect(svc.check(req("c@d.com"), "3.3.3.3")).resolves.toBeDefined();
    rate.clock.now = 61_000;
    await expect(svc.check(req("c@d.com"), "2.2.2.2")).resolves.toBeDefined();
  });

  it("limita o mesmo e-mail e o mesmo CPF vindos de vários IPs", async () => {
    const cpf = "52998224725";
    const svc = service([]);
    for (let i = 0; i < 10; i += 1) await svc.check(req(`${i}@b.com`, cpf), `1.0.0.${i}`);
    await expect(svc.check(req("x@b.com", cpf), "1.0.1.1")).rejects.toMatchObject({
      code: ErrorCode.RATE_LIMITED,
    });
    for (let i = 0; i < 10; i += 1) await svc.check(req("a@b.com"), `2.0.0.${i}`);
    await expect(svc.check(req("A@b.com"), "2.0.1.1")).rejects.toMatchObject({
      code: ErrorCode.RATE_LIMITED,
    });
  });
});
