import { Global, Module } from "@nestjs/common";
import { ToolRegistry } from "./tool-registry";

/** Base do assistente do chat (o Lobo Guará): por enquanto só o registro de tools. */
@Global()
@Module({ providers: [ToolRegistry], exports: [ToolRegistry] })
export class AiModule {}
