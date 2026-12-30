import type { Response } from "express";
import type { ChatEvent, ChatSink } from "./chat-runner";

/** Abre a resposta em Server-Sent Events. Depois que o cliente fecha a conexão, nada é escrito. */
export function openChatStream(res: Response): ChatSink {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  return {
    send(event: ChatEvent, data: unknown): void {
      if (res.writableEnded || res.destroyed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
  };
}
