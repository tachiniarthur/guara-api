import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { type FetchFn, HTTP_FETCH, UpstreamError, postJson } from "../http";

/**
 * E-mail transacional via Resend (https://resend.com/docs/api-reference/emails/send-email,
 * conferido em 2026-10-20): `POST /emails` com `Authorization: Bearer`. O header
 * `Idempotency-Key` (até 256 caracteres, vale 24 h) evita e-mail duplicado quando o job tenta
 * de novo; a mesma chave com outro corpo dá 409 `invalid_idempotent_request`.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Chave de idempotência do envio (evita e-mail duplicado em retentativa de job). */
  idempotencyKey?: string;
  /** Tags do Resend: só letras ASCII, números, `_` e `-`. */
  tags?: Array<{ name: string; value: string }>;
}

export abstract class EmailClient {
  /** `false` quando falta chave ou remetente: o envio é pulado, não falha. */
  abstract readonly configured: boolean;
  abstract send(message: EmailMessage): Promise<{ id: string }>;
}

const SERVICE = "resend";

@Injectable()
export class HttpEmailClient extends EmailClient {
  readonly configured: boolean;
  private readonly baseUrl: string;
  private readonly apiKey: string | undefined;
  private readonly from: string | undefined;

  constructor(
    config: AppConfig,
    @Inject(HTTP_FETCH) private readonly fetchFn: FetchFn,
  ) {
    super();
    this.baseUrl = config.get("RESEND_BASE_URL").replace(/\/$/, "");
    this.apiKey = config.get("RESEND_API_KEY");
    this.from = config.get("EMAIL_FROM");
    this.configured = Boolean(this.apiKey && this.from);
  }

  send(message: EmailMessage): Promise<{ id: string }> {
    if (!this.apiKey || !this.from) {
      return Promise.reject(
        new UpstreamError(SERVICE, "auth", null, "RESEND_API_KEY ou EMAIL_FROM ausente"),
      );
    }
    const headers: Record<string, string> = { Authorization: `Bearer ${this.apiKey}` };
    if (message.idempotencyKey) headers["Idempotency-Key"] = message.idempotencyKey;
    return postJson<{ id: string }>(
      this.fetchFn,
      SERVICE,
      `${this.baseUrl}/emails`,
      {
        from: this.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.tags ? { tags: message.tags } : {}),
      },
      { headers },
    );
  }
}
