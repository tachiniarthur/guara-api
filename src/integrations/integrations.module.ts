import { Global, Module } from "@nestjs/common";
import { AnthropicClient, NotImplementedAnthropicClient } from "./anthropic/anthropic.client";
import { BrapiClient, NotImplementedBrapiClient } from "./brapi/brapi.client";
import { EmailClient, NotImplementedEmailClient } from "./email/email.client";
import { FipeClient, NotImplementedFipeClient } from "./fipe/fipe.client";
import { MalvoClient, NotImplementedMalvoClient } from "./malvo/malvo.client";
import { NotImplementedPushClient, PushClient } from "./push/push.client";

/**
 * Clients de serviços externos. A classe abstrata é o token de injeção: módulos dependem de
 * `MalvoClient`, nunca da implementação. Para implementar, troque o `useClass` aqui.
 * Nenhum front chama estes serviços direto; tudo passa pela API.
 */
@Global()
@Module({
  providers: [
    { provide: MalvoClient, useClass: NotImplementedMalvoClient },
    { provide: BrapiClient, useClass: NotImplementedBrapiClient },
    { provide: AnthropicClient, useClass: NotImplementedAnthropicClient },
    { provide: FipeClient, useClass: NotImplementedFipeClient },
    { provide: PushClient, useClass: NotImplementedPushClient },
    { provide: EmailClient, useClass: NotImplementedEmailClient },
  ],
  exports: [MalvoClient, BrapiClient, AnthropicClient, FipeClient, PushClient, EmailClient],
})
export class IntegrationsModule {}
