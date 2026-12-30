import { Module } from "@nestjs/common";
import { UsersRepository } from "./users.repository";
import { UsersService } from "./users.service";

/** Perfil no worker: só o service, sem as rotas nem o login. */
@Module({
  providers: [UsersService, UsersRepository],
  exports: [UsersService],
})
export class UsersWorkerModule {}
