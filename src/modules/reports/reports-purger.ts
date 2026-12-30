import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { ServiceDatabase } from "@/infra/database";
import { StorageClient } from "@/integrations";
import { REPORTS_BUCKET, exportIdOfPath } from "./report-files";
import { ReportsRepository } from "./reports.repository";

const BATCH = 500;

/**
 * Job `purge-expired-reports`: apaga do Storage os arquivos vencidos e marca os pedidos como
 * `expired`, em lotes. O arquivo sai antes da marcação: se o Storage falhar, o job tenta de novo.
 * Depois apaga os arquivos sem pedido: o de uma conta ou de um pedido excluído enquanto o worker
 * gravava o arquivo.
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

  async purgeOrphans(): Promise<{ orphans: number }> {
    let orphans = 0;
    for (const folder of await this.storage.listFolders(REPORTS_BUCKET)) {
      // A pasta é o id do usuário; outra coisa no bucket não é nossa para apagar.
      if (!z.uuid().safeParse(folder).success) continue;
      // Os arquivos são lidos antes dos pedidos: um pedido novo no meio não parece órfão.
      const paths = await this.storage.list(REPORTS_BUCKET, folder);
      const owned = await this.serviceDb.db.transaction((tx) =>
        this.repository.idsWithFile(tx, folder),
      );
      const orphanPaths = paths.filter((path) => !owned.has(exportIdOfPath(path)));
      if (orphanPaths.length > 0) await this.storage.remove(REPORTS_BUCKET, orphanPaths);
      orphans += orphanPaths.length;
    }
    return { orphans };
  }
}
