import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";
import { AppConfig } from "@/config";
import { AppModule } from "./app.module";
import { WorkerModule } from "./worker.module";
import { configureHttpApp } from "./bootstrap/configure-http-app";
import { validateEnvOrExit } from "./bootstrap/validate-env";

/**
 * Processo HTTP. Os consumidores de fila rodam em outro processo (`worker.ts`), menos com
 * `RUN_WORKER_IN_PROCESS=true` (ambiente de teste numa máquina só): aí o worker sobe junto.
 */
async function bootstrap(): Promise<void> {
  validateEnvOrExit();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  configureHttpApp(app);

  const config = app.get(AppConfig);
  if (config.get("RUN_WORKER_IN_PROCESS")) {
    const worker = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
    worker.useLogger(worker.get(Logger));
    worker.enableShutdownHooks();
    worker.get(Logger).log("worker iniciado no processo da API");
  }

  await app.listen(config.get("PORT"));
}

void bootstrap();
