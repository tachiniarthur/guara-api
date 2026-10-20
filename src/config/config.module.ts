import { Global, Module } from "@nestjs/common";
import { AppConfig } from "./config.service";
import { loadEnv } from "./load-env";

@Global()
@Module({
  providers: [{ provide: AppConfig, useFactory: () => new AppConfig(loadEnv()) }],
  exports: [AppConfig],
})
export class ConfigModule {}
