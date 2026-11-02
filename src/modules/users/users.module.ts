import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { EmailStatusService } from "./email-status.service";
import { LoginService } from "./login.service";
import { UsersController } from "./users.controller";
import { UsersRepository } from "./users.repository";
import { UsersService } from "./users.service";

/** Módulo de referência do padrão. Exporta só o service; o repository é privado. */
@Module({
  controllers: [UsersController, AuthController],
  providers: [UsersService, UsersRepository, EmailStatusService, LoginService],
  exports: [UsersService],
})
export class UsersModule {}
