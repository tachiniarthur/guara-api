import { Global, Module } from "@nestjs/common";
import { RateLimiter } from "./rate-limiter";

/** `RateLimiter` para qualquer módulo HTTP (depende do `CacheModule`, também global). */
@Global()
@Module({ providers: [RateLimiter], exports: [RateLimiter] })
export class RateLimitModule {}
