import type { z } from "zod";

/**
 * Contexto de execução de uma tool. O `userId` vem SEMPRE da sessão autenticada, nunca da
 * entrada gerada pelo modelo, para uma tool não conseguir ler dados de outro usuário.
 */
export interface AgentToolContext {
  readonly userId: string;
}

/**
 * Tool que os assistentes de IA podem chamar. Cada módulo de domínio declara as suas em
 * `<nome>.ai-tools.ts`, sempre chamando o próprio service (nunca o repository).
 */
export interface AgentTool<TInput extends z.ZodType = z.ZodType, TOutput = unknown> {
  /** Nome estável, em snake_case (ex.: `list_transactions`). */
  readonly name: string;
  /** Descrição para o modelo: o que faz e quando usar. */
  readonly description: string;
  readonly inputSchema: TInput;
  execute(ctx: AgentToolContext, input: z.output<TInput>): Promise<TOutput>;
}

/** Tipa a tool pelo schema e a devolve no formato do registro. */
export function defineTool<TInput extends z.ZodType, TOutput>(
  tool: AgentTool<TInput, TOutput>,
): AgentTool {
  return tool;
}
