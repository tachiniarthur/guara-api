import { Module } from "@nestjs/common";
import { UsersModule } from "@/modules/users/users.module";
import { ConnectionsRepository } from "./connections.repository";
import { ConnectionsService } from "./connections.service";
import { HolderCpfService } from "./holder-cpf.service";

/**
 * Conexões de Open Finance (contrato C1, mínimo). Sem rotas ainda (E01). Os services recebem o
 * executor, então o mesmo módulo serve à API e ao worker. `HolderCpfService` é a regra do
 * titular (o banco precisa estar no CPF da conta), para a E01 chamar ao criar a conexão.
 */
@Module({
  imports: [UsersModule],
  providers: [ConnectionsService, ConnectionsRepository, HolderCpfService],
  exports: [ConnectionsService, HolderCpfService],
})
export class ConnectionsModule {}
