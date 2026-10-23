/**
 * Janela do histórico enviada ao modelo: só as últimas mensagens da conversa, até um teto de
 * tokens estimados. TS puro, sem Nest.
 *
 * - Só texto: blocos de tool e de pensamento de respostas antigas não voltam (os dados podem ter
 *   mudado; a tool é chamada de novo se precisar).
 * - Corta por turno inteiro (uma mensagem do usuário e as respostas a ela), dos mais antigos
 *   para os mais novos, e a janela sempre começa numa mensagem do usuário.
 * - O turno atual (a última mensagem do usuário) entra sempre.
 * - Mensagens seguidas do mesmo papel (Capivara e o assistente que ela chamou) viram uma só.
 */
import { estimateTokens } from "./usage";

export interface HistoryMessage {
  role: "user" | "assistant";
  text: string;
}

export function historyWindow(messages: HistoryMessage[], maxTokens: number): HistoryMessage[] {
  const turns: HistoryMessage[][] = [];
  for (const message of messages) {
    if (!message.text.trim()) continue;
    if (message.role === "user" || turns.length === 0) turns.push([message]);
    else turns.at(-1)!.push(message);
  }
  // Resposta sem pergunta antes (não deveria existir): fora.
  if (turns[0]?.[0]?.role === "assistant") turns.shift();

  const kept: HistoryMessage[][] = [];
  let used = 0;
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index]!;
    const cost = turn.reduce((sum, message) => sum + estimateTokens(message.text), 0);
    if (kept.length > 0 && used + cost > maxTokens) break;
    kept.unshift(turn);
    used += cost;
  }

  const merged: HistoryMessage[] = [];
  for (const message of kept.flat()) {
    const last = merged.at(-1);
    if (last && last.role === message.role) last.text = `${last.text}\n\n${message.text}`;
    else merged.push({ ...message });
  }
  return merged;
}
