import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { RateLimiter } from "./rate-limiter";
import { UserRateLimitGuard } from "./user-rate-limit.guard";

/**
 * `RateLimiter` para qualquer módulo HTTP (depende do `CacheModule`, também global) e o limite por
 * usuário. Os guards globais rodam na ordem em que os módulos são importados: este fica depois do
 * `AuthModule` e antes do `PlansModule`.
 */
@Global()
@Module({
  providers: [RateLimiter, { provide: APP_GUARD, useClass: UserRateLimitGuard }],
  exports: [RateLimiter],
})
export class RateLimitModule {}
