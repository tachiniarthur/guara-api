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
});
