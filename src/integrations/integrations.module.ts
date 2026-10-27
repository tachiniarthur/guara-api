import { Global, Module } from "@nestjs/common";
import { AppConfig } from "@/config";
import { AnthropicClient, SdkAnthropicClient } from "./anthropic/anthropic.client";
import { BcbSgsClient, HttpBcbSgsClient } from "./bcb/bcb-sgs.client";
import { BrapiClient, HttpBrapiClient } from "./brapi/brapi.client";
import { EmailClient, HttpEmailClient } from "./email/email.client";
import { FipeClient, NotImplementedFipeClient } from "./fipe/fipe.client";
import { type FetchFn, HTTP_FETCH, refuseFetch } from "./http";
import { MalvoClient, NotImplementedMalvoClient } from "./malvo/malvo.client";
import { HttpPushClient, PushClient } from "./push/push.client";
import { StorageClient, SupabaseStorageClient } from "./storage/storage.client";
import { AuthAdminClient, SupabaseAuthAdminClient } from "./supabase-auth/auth-admin.client";

/**
 * Clients de serviços externos. A classe abstrata é o token de injeção: módulos dependem de
 * `MalvoClient`, nunca da implementação. Para implementar, troque o `useClass` aqui.
 * Nenhum front chama estes serviços direto; tudo passa pela API.
 *
 * Em `NODE_ENV=test` o `fetch` injetado recusa qualquer chamada: teste que precisa de um
 * serviço externo sobrescreve o client (ou o `HTTP_FETCH`) com um falso.
 */
@Global()
@Module({
  providers: [
    {
      provide: HTTP_FETCH,
      inject: [AppConfig],
      useFactory: (config: AppConfig): FetchFn =>
        config.get("NODE_ENV") === "test" ? refuseFetch : (input, init) => fetch(input, init),
    },
    { provide: MalvoClient, useClass: NotImplementedMalvoClient },
    { provide: BrapiClient, useClass: HttpBrapiClient },
    { provide: BcbSgsClient, useClass: HttpBcbSgsClient },
    { provide: AnthropicClient, useClass: SdkAnthropicClient },
    { provide: FipeClient, useClass: NotImplementedFipeClient },
    { provide: PushClient, useClass: HttpPushClient },
    { provide: EmailClient, useClass: HttpEmailClient },
    { provide: StorageClient, useClass: SupabaseStorageClient },
    { provide: AuthAdminClient, useClass: SupabaseAuthAdminClient },
  ],
  exports: [
    HTTP_FETCH,
    MalvoClient,
    BrapiClient,
    BcbSgsClient,
    AnthropicClient,
    FipeClient,
    PushClient,
    EmailClient,
    StorageClient,
    AuthAdminClient,
  ],
})
export class IntegrationsModule {}
