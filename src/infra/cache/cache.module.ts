import { Global, Module } from "@nestjs/common";
import { AppConfig } from "@/config";
import { CacheService } from "./cache.service";
import { REDIS, createRedis } from "./redis.provider";

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => createRedis(config.get("REDIS_URL")),
    },
    CacheService,
  ],
  exports: [CacheService],
})
export class CacheModule {}
