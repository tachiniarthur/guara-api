import type { CacheService } from "@/infra/cache";
import type { Database } from "@/infra/database";
import { HealthService } from "./health.service";

function serviceWith(db: () => Promise<void>, redis: () => Promise<void>) {
  return new HealthService(
    { ping: db } as unknown as Database,
    { ping: redis } as unknown as CacheService,
  );
}

describe("HealthService", () => {
  it("ok quando banco e Redis respondem", async () => {
    const service = serviceWith(
      () => Promise.resolve(),
      () => Promise.resolve(),
    );
    await expect(service.check()).resolves.toEqual({
      status: "ok",
      checks: { database: "up", redis: "up" },
    });
  });

  it("error quando alguma dependência falha", async () => {
    const service = serviceWith(
      () => Promise.reject(new Error("ECONNREFUSED")),
      () => Promise.resolve(),
    );
    await expect(service.check()).resolves.toEqual({
      status: "error",
      checks: { database: "down", redis: "up" },
    });
  });

  it("pedidos seguidos usam a mesma conferência; depois de 3 segundos, confere de novo", async () => {
    const ping = jest.fn(() => Promise.resolve());
    const service = serviceWith(ping, () => Promise.resolve());
    await Promise.all([service.check(0), service.check(10), service.check(2_999)]);
    expect(ping).toHaveBeenCalledTimes(1);
    await service.check(3_000);
    expect(ping).toHaveBeenCalledTimes(2);
  });
});
