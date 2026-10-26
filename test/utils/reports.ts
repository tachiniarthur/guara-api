import { Test } from "@nestjs/testing";
import { HTTP_FETCH, StorageClient } from "@/integrations";
import type { InMemoryStorageClient } from "@/integrations/storage/testing";
import { ReportGenerator } from "@/modules/reports/report-generator";
import { ReportsPurger } from "@/modules/reports/reports-purger";
import { WorkerModule } from "@/worker.module";
import { fixtureFetch } from "./fixture-fetch";

/**
 * O gerador e a limpeza de relatórios como o worker monta (`WorkerModule` inteiro, com o
 * Storage falso). Só compila: sem `init()`, nenhum processor do BullMQ consome as filas, e o
 * teste chama o job direto.
 */
export async function createReportsRig(storage: InMemoryStorageClient) {
  const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
    .overrideProvider(StorageClient)
    .useValue(storage)
    .overrideProvider(HTTP_FETCH)
    .useValue(fixtureFetch().fetchFn)
    .compile();
  const generator = moduleRef.get(ReportGenerator);
  return {
    generator,
    purger: moduleRef.get(ReportsPurger),
    /** Roda o `generate-report` como a última tentativa do job. */
    generate: (userId: string, exportId: string) =>
      generator.generate(userId, exportId, { finalAttempt: true }),
    close: () => moduleRef.close(),
  };
}
