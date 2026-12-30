import { Module } from "@nestjs/common";
import { AccountsRepository } from "./accounts.repository";
import { AccountsService } from "./accounts.service";

/** Contas e cartões (contrato C1, leitura). Serve à API e ao worker. Rotas na E03. */
@Module({ providers: [AccountsRepository, AccountsService], exports: [AccountsService] })
export class AccountsModule {}
