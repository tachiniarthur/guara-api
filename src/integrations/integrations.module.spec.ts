import { Test } from "@nestjs/testing";
import {
  AnthropicClient,
  BrapiClient,
  EmailClient,
  FipeClient,
  IntegrationsModule,
  MalvoClient,
  NotImplementedError,
  PushClient,
} from "./index";

describe("IntegrationsModule", () => {
  it("resolve todos os clients e nenhum faz chamada real ainda", async () => {
    const moduleRef = await Test.createTestingModule({ imports: [IntegrationsModule] }).compile();
    const calls: Array<() => unknown> = [
      () => moduleRef.get(MalvoClient).listAccounts("item"),
      () => moduleRef.get(BrapiClient).getQuotes(["PETR4"]),
      () =>
        moduleRef.get(AnthropicClient).createMessage({ system: "", messages: [], maxTokens: 1 }),
      () => moduleRef.get(FipeClient).listBrands("cars"),
      () => moduleRef.get(PushClient).send([]),
      () => moduleRef.get(EmailClient).send({ to: "a@b.c", subject: "", html: "", text: "" }),
    ];
    for (const call of calls) {
      expect(call).toThrow(NotImplementedError);
    }
  });
});
