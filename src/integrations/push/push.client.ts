import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { type FetchFn, HTTP_FETCH, postJson } from "../http";

/**
 * Expo Push (https://docs.expo.dev/push-notifications/sending-notifications/, conferido em
 * 2026-10-20): `POST /send` com até 100 mensagens e `POST /getReceipts` com até 1000 ids. O
 * token de acesso (`EXPO_ACCESS_TOKEN`) só é exigido com o "enhanced push security" ligado, mas
 * vai sempre que existir. Recibos ficam disponíveis por 24 h; a Expo sugere consultar ~15 min
 * depois do envio.
 */

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default";
  priority?: "default" | "normal" | "high";
  channelId?: string;
}

export interface PushErrorDetails {
  /** `DeviceNotRegistered`, `MessageTooBig`, `MessageRateExceeded`, `InvalidCredentials`... */
  error?: string;
}

export type PushTicket =
  { status: "ok"; id: string } | { status: "error"; message: string; details?: PushErrorDetails };

export type PushReceipt =
  { status: "ok" } | { status: "error"; message: string; details?: PushErrorDetails };

export abstract class PushClient {
  /** Um ticket por mensagem, na mesma ordem. */
  abstract send(messages: PushMessage[]): Promise<PushTicket[]>;
  /** Recibo por id de ticket; ids ainda sem recibo ficam de fora. */
  abstract getReceipts(ticketIds: string[]): Promise<Record<string, PushReceipt>>;
}

const SERVICE = "expo-push";
const MAX_MESSAGES_PER_REQUEST = 100;
const MAX_RECEIPTS_PER_REQUEST = 1000;

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

@Injectable()
export class HttpPushClient extends PushClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(
    config: AppConfig,
    @Inject(HTTP_FETCH) private readonly fetchFn: FetchFn,
  ) {
    super();
    this.baseUrl = config.get("EXPO_PUSH_BASE_URL").replace(/\/$/, "");
    const token = config.get("EXPO_ACCESS_TOKEN");
    this.headers = token ? { Authorization: `Bearer ${token}` } : {};
  }

  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    const tickets: PushTicket[] = [];
    for (const batch of chunk(messages, MAX_MESSAGES_PER_REQUEST)) {
      const body = await postJson<{ data?: PushTicket[] }>(
        this.fetchFn,
        SERVICE,
        `${this.baseUrl}/send`,
        batch,
        { headers: this.headers },
      );
      const data = body.data ?? [];
      // A Expo devolve um ticket por mensagem; se faltar, trata como erro daquela mensagem.
      for (let i = 0; i < batch.length; i += 1) {
        tickets.push(data[i] ?? { status: "error", message: "sem ticket na resposta" });
      }
    }
    return tickets;
  }

  async getReceipts(ticketIds: string[]): Promise<Record<string, PushReceipt>> {
    const receipts: Record<string, PushReceipt> = {};
    for (const ids of chunk(ticketIds, MAX_RECEIPTS_PER_REQUEST)) {
      const body = await postJson<{ data?: Record<string, PushReceipt> }>(
        this.fetchFn,
        SERVICE,
        `${this.baseUrl}/getReceipts`,
        { ids },
        { headers: this.headers },
      );
      Object.assign(receipts, body.data ?? {});
    }
    return receipts;
  }
}
