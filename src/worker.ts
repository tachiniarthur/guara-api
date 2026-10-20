import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";
import { validateEnvOrExit } from "./bootstrap/validate-env";
import { WorkerModule } from "./worker.module";

/**
 * Processo do worker: sem servidor HTTP. Sobe só o contexto de injeção com os processors
 * das filas (registrados no WorkerModule) e encerra com graça no SIGTERM.
 */
async function bootstrap(): Promise<void> {
  validateEnvOrExit();

  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  app.get(Logger).log("worker iniciado");
}

void bootstrap();
