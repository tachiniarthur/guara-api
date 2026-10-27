import { Module } from "@nestjs/common";
import { ConnectionsService } from "./connections.service";

/**
 * Conexões de Open Finance (contrato C1, mínimo). Sem rotas ainda (E01). O service recebe o
 * executor, então o mesmo módulo serve à API e ao worker.
 */
@Module({ providers: [ConnectionsService], exports: [ConnectionsService] })
export class ConnectionsModule {}
