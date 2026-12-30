/** Um evento de Server-Sent Events da rota de mensagens do chat. */
export interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

/** Separa o corpo `text/event-stream` nos eventos, na ordem em que saíram. */
export function parseSse(text: string): SseEvent[] {
  return text
    .split("\n\n")
    .filter((block) => block.trim())
    .map((block) => {
      const lines = block.split("\n");
      const event = lines.find((line) => line.startsWith("event: "))!.slice(7);
      const data = lines.find((line) => line.startsWith("data: "))!.slice(6);
      return { event, data: JSON.parse(data) as Record<string, unknown> };
    });
}
