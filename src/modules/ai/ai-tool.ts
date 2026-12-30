import type { z } from "zod";

/**
 * Contexto de execução de uma tool. O `userId` vem SEMPRE da sessão autenticada, nunca da
 * entrada gerada pelo modelo, para uma tool não conseguir ler dados de outro usuário.
 */
export interface AiToolContext {
  readonly userId: string;
}

/**
 * Tool que o assistente de IA (o Lobo Guará) pode chamar. Cada módulo de domínio declara as suas em
 * `<nome>.ai-tools.ts`, sempre chamando o próprio service (nunca o repository).
 */
export interface AiTool<TInput extends z.ZodType = z.ZodType, TOutput = unknown> {
  /** Nome estável, em snake_case (ex.: `list_transactions`). */
  readonly name: string;
  /** O que ela consulta, para a pessoa ler depois de "Consultando" (ex.: "suas metas"). */
  readonly label: string;
  /** Descrição para o modelo: o que faz e quando usar. */
  readonly description: string;
  readonly inputSchema: TInput;
  execute(ctx: AiToolContext, input: z.output<TInput>): Promise<TOutput>;
}

/** Tipa a tool pelo schema e a devolve no formato do registro. */
export function defineTool<TInput extends z.ZodType, TOutput>(
  tool: AiTool<TInput, TOutput>,
): AiTool {
  return tool;
}
