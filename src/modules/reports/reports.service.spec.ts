import { InMemoryStorageClient } from "@/integrations/storage/testing";
import type { Database } from "@/infra/database";
import { REPORTS_BUCKET } from "./report-files";
import type { ReportsRepository } from "./reports.repository";
import { ReportsService } from "./reports.service";

describe("ReportsService.purgeUser (contrato C3)", () => {
  it("apaga a pasta do usuário no bucket, sem tocar nas outras; idempotente", async () => {
    const storage = new InMemoryStorageClient();
    await storage.upload(REPORTS_BUCKET, "u1/a.csv", Buffer.from("a"), "text/csv");
    await storage.upload(REPORTS_BUCKET, "u1/b.pdf", Buffer.from("b"), "application/pdf");
    await storage.upload(REPORTS_BUCKET, "u2/c.json", Buffer.from("c"), "application/json");
    const service = new ReportsService(
      {} as Database,
      {} as ReportsRepository,
      storage,
      {} as never,
      {} as never,
    );

    await service.purgeUser("u1");
    expect(storage.paths(REPORTS_BUCKET)).toEqual(["u2/c.json"]);
    await expect(service.purgeUser("u1")).resolves.toBeUndefined();
    await expect(service.purgeUser("nunca-exportou")).resolves.toBeUndefined();
  });
});
