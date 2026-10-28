import { ErrorCode } from "@/common/errors";
import type { Database } from "@/infra/database";
import { EmailStatusService } from "./email-status.service";

function service(providers: string[]) {
  const database = {
    asApi: jest.fn((fn: (tx: unknown) => Promise<unknown>) =>
      fn({ execute: jest.fn().mockResolvedValue([{ providers }]) }),
    ),
  } as unknown as Database;
  return new EmailStatusService(database);
}

describe("EmailStatusService", () => {
  it("diz se o e-mail tem conta e por quais meios (só os conhecidos)", async () => {
    await expect(service(["email", "google"]).check("a@b.com", "1.1.1.1")).resolves.toEqual({
      exists: true,
      providers: ["email", "google"],
    });
    await expect(service(["phone"]).check("a@b.com", "1.1.1.1")).resolves.toEqual({
      exists: false,
      providers: [],
    });
    await expect(service([]).check("a@b.com", "1.1.1.1")).resolves.toEqual({
      exists: false,
      providers: [],
    });
  });

  it("limita a 10 pedidos por minuto por IP", async () => {
    const svc = service([]);
    for (let i = 0; i < 10; i += 1) await svc.check("a@b.com", "2.2.2.2", 0);
    await expect(svc.check("a@b.com", "2.2.2.2", 1_000)).rejects.toMatchObject({
      code: ErrorCode.RATE_LIMITED,
    });
    // Outro IP e a janela seguinte passam.
    await expect(svc.check("a@b.com", "3.3.3.3", 1_000)).resolves.toBeDefined();
    await expect(svc.check("a@b.com", "2.2.2.2", 61_000)).resolves.toBeDefined();
  });
});
