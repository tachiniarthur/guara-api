import { Module } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ZodSerializerInterceptor, ZodValidationPipe } from "nestjs-zod";
import { AuthModule } from "@/common/auth";
import { GlobalExceptionFilter } from "@/common/errors";
import { ConfigModule } from "@/config";
import { CacheModule } from "@/infra/cache";
import { DatabaseModule } from "@/infra/database";
import { LoggerModule } from "@/infra/logger";
import { QueueModule } from "@/infra/queue";

/** Módulo raiz do processo HTTP. */
@Module({
  imports: [ConfigModule, LoggerModule, DatabaseModule, CacheModule, QueueModule, AuthModule],
  providers: [
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
  ],
})
export class AppModule {}
