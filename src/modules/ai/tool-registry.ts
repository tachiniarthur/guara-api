import { Injectable } from "@nestjs/common";
import { z } from "zod";
import type { LlmToolDefinition } from "@/integrations";
import type { AgentTool, AgentToolContext } from "./agent-tool";

const TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;

export class ToolRegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolRegistryError";
  }
}

/** Registro simples das tools disponíveis para os assistentes. Ainda não chama o Claude. */
@Injectable()
export class ToolRegistry {
  private readonly tools = new Map<string, AgentTool>();

  register(tool: AgentTool): void {
    if (!TOOL_NAME.test(tool.name)) {
      throw new ToolRegistryError(`nome de tool inválido: "${tool.name}" (use snake_case)`);
    }
    if (this.tools.has(tool.name)) {
      throw new ToolRegistryError(`tool duplicada: "${tool.name}"`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  list(): AgentTool[] {
    return [...this.tools.values()];
  }

  /** Definições no formato que o client de LLM recebe (JSON Schema gerado do zod). */
  definitions(): LlmToolDefinition[] {
    return this.list().map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: z.toJSONSchema(tool.inputSchema, { io: "input" }),
    }));
  }

  /**
   * Valida a entrada vinda do modelo com o schema da tool e executa com o contexto da sessão.
   * Entrada inválida lança ZodError (o loop do assistente devolve o erro ao modelo).
   */
  async execute(name: string, ctx: AgentToolContext, rawInput: unknown): Promise<unknown> {
    const tool = this.tools.get(name);
    if (!tool) throw new ToolRegistryError(`tool desconhecida: "${name}"`);
    const input: unknown = tool.inputSchema.parse(rawInput);
    return tool.execute(ctx, input);
  }
}
