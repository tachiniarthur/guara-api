import { Injectable } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { StorageClient } from "@/integrations";
import { REPORTS_BUCKET } from "./report-files";
import { ReportsRepository } from "./reports.repository";

const BATCH = 500;

/**
 * Job `purge-expired-reports`: apaga do Storage os arquivos vencidos e marca os pedidos como
 * `expired`, em lotes. O arquivo sai antes da marcação: se o Storage falhar, o job tenta de novo.
 */
@Injectable()
export class ReportsPurger {
  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: ReportsRepository,
    private readonly storage: StorageClient,
  ) {}

  async purgeExpired(now = new Date()): Promise<{ expired: number }> {
    let expired = 0;
    for (;;) {
      const rows = await this.serviceDb.db.transaction((tx) =>
        this.repository.listExpired(tx, now, BATCH),
      );
      if (rows.length === 0) return { expired };
      const paths = rows.flatMap((row) => (row.storagePath ? [row.storagePath] : []));
      await this.storage.remove(REPORTS_BUCKET, paths);
      await this.serviceDb.db.transaction((tx) =>
        this.repository.markExpired(
          tx,
          rows.map((row) => row.id),
        ),
      );
      expired += rows.length;
      if (rows.length < BATCH) return { expired };
    }
  }
}
