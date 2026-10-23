import { ReportsService } from "./reports.service";

describe("ReportsService.purgeUser (stub do contrato C3)", () => {
  it("resolve sem erro, mesmo chamado duas vezes", async () => {
    const service = new ReportsService();
    await expect(
      service.purgeUser("00000000-0000-0000-0000-000000000001"),
    ).resolves.toBeUndefined();
    await expect(
      service.purgeUser("00000000-0000-0000-0000-000000000001"),
    ).resolves.toBeUndefined();
  });
});
