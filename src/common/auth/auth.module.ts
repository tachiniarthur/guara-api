import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AppConfig } from "@/config";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { TokenVerifier } from "./token-verifier";

@Global()
@Module({
  providers: [
    {
      provide: TokenVerifier,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => TokenVerifier.fromConfig(config),
    },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
  exports: [TokenVerifier],
})
export class AuthModule {}
