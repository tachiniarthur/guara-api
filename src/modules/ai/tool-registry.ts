import { Injectable } from "@nestjs/common";
import { z } from "zod";
import type { LlmTool } from "@/integrations";
import type { AiTool, AiToolContext } from "./ai-tool";

/** Consulta gravada por uma tool que não existe mais. */
const UNKNOWN_TOOL_LABEL = "seus dados";
const TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;

export class ToolRegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolRegistryError";
  }
}

/**
 * Registro das tools do assistente. Cada módulo registra as suas (`<módulo>.ai-tools.ts`) na
 * subida; o chat pede as definições e executa as chamadas do modelo.
 */
@Injectable()
export class ToolRegistry {
  private readonly tools = new Map<string, AiTool>();

  register(tool: AiTool): void {
    if (!TOOL_NAME.test(tool.name)) {
      throw new ToolRegistryError(`nome de tool inválido: "${tool.name}" (use snake_case)`);
    }
    if (this.tools.has(tool.name)) {
      throw new ToolRegistryError(`tool duplicada: "${tool.name}"`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): AiTool | undefined {
    return this.tools.get(name);
  }

  /** O que a tool consulta, em português ("suas metas"). */
  labelOf(name: string): string {
    return this.tools.get(name)?.label ?? UNKNOWN_TOOL_LABEL;
  }

  list(): AiTool[] {
    return [...this.tools.values()];
  }

  /**
   * Definições no formato da Messages API (JSON Schema gerado do zod), em ordem de nome: o
   * prefixo do prompt fica igual entre chamadas e o cache funciona. Sem `names`, todas.
   */
  definitions(names?: string[]): LlmTool[] {
    const tools = names ? names.map((name) => this.require(name)) : this.list();
    return [...tools]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((tool) => {
        const { $schema: _ignored, ...schema } = z.toJSONSchema(tool.inputSchema, { io: "input" });
        return {
          name: tool.name,
          description: tool.description,
          input_schema: schema as LlmTool["input_schema"],
        };
      });
  }

  /**
   * Valida a entrada vinda do modelo com o schema da tool e executa com o contexto da sessão.
   * Entrada inválida lança ZodError (o loop do assistente devolve o erro ao modelo).
   */
  async execute(name: string, ctx: AiToolContext, rawInput: unknown): Promise<unknown> {
    const tool = this.require(name);
    const input: unknown = tool.inputSchema.parse(rawInput);
    return tool.execute(ctx, input);
  }

  private require(name: string): AiTool {
    const tool = this.tools.get(name);
    if (!tool) throw new ToolRegistryError(`tool desconhecida: "${name}"`);
    return tool;
  }
}
