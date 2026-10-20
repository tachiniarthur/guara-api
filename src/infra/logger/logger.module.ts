import { Module } from "@nestjs/common";
import { LoggerModule as PinoLoggerModule } from "nestjs-pino";
import { randomUUID } from "node:crypto";
import { AppConfig } from "@/config";
import { buildPinoOptions } from "./pino-options";

@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          ...buildPinoOptions({
            level: config.get("LOG_LEVEL"),
            pretty: config.get("NODE_ENV") === "development",
          }),
          genReqId: (req, res) => {
            const header = req.headers["x-request-id"];
            const id = typeof header === "string" && header.length <= 128 ? header : randomUUID();
            res.setHeader("x-request-id", id);
            return id;
          },
          // Não loga corpo de requisição nem de resposta (podem ter dados financeiros).
          serializers: {
            req: (req: { id: unknown; method: unknown; url: unknown; headers: unknown }) => ({
              id: req.id,
              method: req.method,
              url: req.url,
              headers: req.headers,
            }),
          },
          customLogLevel: (_req, res, error) =>
            error || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
          autoLogging: { ignore: (req) => req.url === "/v1/health" },
        },
      }),
    }),
  ],
})
export class LoggerModule {}
