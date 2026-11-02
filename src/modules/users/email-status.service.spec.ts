import { ErrorCode } from "@/common/errors";
import type { Database } from "@/infra/database";
import { CryptoService } from "@/infra/crypto";
import { EmailStatusService } from "./email-status.service";

const crypto = new CryptoService({ get: () => Buffer.alloc(32, 7).toString("base64") } as never);

function service(providers: string[], taken = false) {
  const execute = jest.fn().mockImplementation((query: { queryChunks?: unknown[] }) => {
    const text = JSON.stringify(query.queryChunks ?? query);
    return Promise.resolve(text.includes("cpf_registered") ? [{ taken }] : [{ providers }]);
  });
  const database = {
    asApi: jest.fn((fn: (tx: unknown) => Promise<unknown>) => fn({ execute })),
  } as unknown as Database;
  return new EmailStatusService(database, crypto);
}

const req = (email = "a@b.com", cpf?: string) => ({ email, ...(cpf ? { cpf } : {}) });

describe("EmailStatusService", () => {
  it("diz se o e-mail tem conta e por quais meios (só os conhecidos)", async () => {
    await expect(service(["email", "google"]).check(req(), "1.1.1.1")).resolves.toEqual({
      exists: true,
      providers: ["email", "google"],
      cpfRegistered: false,
    });
    await expect(service(["phone"]).check(req(), "1.1.1.1")).resolves.toEqual({
      exists: false,
      providers: [],
      cpfRegistered: false,
    });
    await expect(service([]).check(req(), "1.1.1.1")).resolves.toEqual({
      exists: false,
      providers: [],
      cpfRegistered: false,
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
    const svc = service([]);
    for (let i = 0; i < 10; i += 1) await svc.check(req(), "2.2.2.2", 0);
    await expect(svc.check(req(), "2.2.2.2", 1_000)).rejects.toMatchObject({
      code: ErrorCode.RATE_LIMITED,
    });
    // Outro IP e a janela seguinte passam.
    await expect(svc.check(req(), "3.3.3.3", 1_000)).resolves.toBeDefined();
    await expect(svc.check(req(), "2.2.2.2", 61_000)).resolves.toBeDefined();
  });
});
