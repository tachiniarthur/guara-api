import { Injectable } from "@nestjs/common";
import { NotImplementedError } from "../not-implemented.error";

/** E-mail transacional via Resend. */

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Chave de idempotência do envio (evita e-mail duplicado em retentativa de job). */
  idempotencyKey?: string;
}

export abstract class EmailClient {
  abstract send(message: EmailMessage): Promise<{ id: string }>;
}

@Injectable()
export class NotImplementedEmailClient implements EmailClient {
  send(): Promise<{ id: string }> {
    throw new NotImplementedError("resend", "send");
  }
}
