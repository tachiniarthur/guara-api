import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";
import { AppConfig } from "@/config";
import { AppModule } from "./app.module";
import { configureHttpApp } from "./bootstrap/configure-http-app";
import { validateEnvOrExit } from "./bootstrap/validate-env";

/** Processo HTTP. Os consumidores de fila rodam em outro processo (`worker.ts`). */
async function bootstrap(): Promise<void> {
  validateEnvOrExit();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  configureHttpApp(app);

  await app.listen(app.get(AppConfig).get("PORT"));
}

void bootstrap();
