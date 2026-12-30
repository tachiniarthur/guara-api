import { Module } from "@nestjs/common";
import { InboxRepository } from "./inbox.repository";
import { Notifier } from "./notifier.service";

/**
 * Só o `notify()`: grava na inbox e enfileira a entrega. Não traz o processor da fila, então
 * serve a qualquer processo que dispare aviso (jobs, seeders e testes).
 */
@Module({
  providers: [Notifier, InboxRepository],
  exports: [Notifier],
})
export class NotifierModule {}
