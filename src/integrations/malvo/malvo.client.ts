import { Injectable } from "@nestjs/common";
import { NotImplementedError } from "../not-implemented.error";

/*
 * Malvo (agregador de Open Finance). Contrato PROVISÓRIO: métodos, campos e nomes precisam ser
 * confirmados na documentação da Malvo antes da implementação real.
 */

export interface MalvoConnectSession {
  /** Token/URL que o front usa para abrir o fluxo de consentimento. */
  connectToken: string;
  expiresAt: Date;
}

export interface MalvoItem {
  id: string;
  institutionName: string;
  status: "active" | "updating" | "login_error" | "outdated" | "revoked";
  lastSyncedAt: Date | null;
}

export interface MalvoAccount {
  id: string;
  itemId: string;
  type: "checking" | "savings" | "credit_card" | "investment" | "other";
  name: string;
  balanceCents: number | null;
  currency: string;
}

export interface MalvoTransaction {
  id: string;
  accountId: string;
  amountCents: number;
  /** Texto livre do banco: dado sensível, nunca logar. */
  description: string;
  postedAt: Date;
  category: string | null;
}

/** Titular do item (dados cadastrais do Open Finance). Dado sensível: nunca logar. */
export interface MalvoIdentity {
  /** CPF (ou CNPJ) do titular como o banco devolve, com ou sem máscara; `null` se não veio. */
  document: string | null;
}

export interface MalvoPage<T> {
  data: T[];
  nextCursor: string | null;
}

export abstract class MalvoClient {
  abstract createConnectSession(userId: string): Promise<MalvoConnectSession>;
  abstract getItem(itemId: string): Promise<MalvoItem>;
  abstract deleteItem(itemId: string): Promise<void>;
  /** Quem é o titular do item (exige a permissão de dados cadastrais no consentimento). */
  abstract getItemIdentity(itemId: string): Promise<MalvoIdentity>;
  abstract listAccounts(itemId: string): Promise<MalvoAccount[]>;
  abstract listTransactions(
    accountId: string,
    range: { from: Date; to: Date; cursor?: string },
  ): Promise<MalvoPage<MalvoTransaction>>;
  /** Confere a assinatura do webhook com o corpo cru da requisição. */
  abstract verifyWebhookSignature(rawBody: Buffer, signature: string): boolean;
}

@Injectable()
export class NotImplementedMalvoClient implements MalvoClient {
  createConnectSession(): Promise<MalvoConnectSession> {
    throw new NotImplementedError("malvo", "createConnectSession");
  }
  getItem(): Promise<MalvoItem> {
    throw new NotImplementedError("malvo", "getItem");
  }
  deleteItem(): Promise<void> {
    throw new NotImplementedError("malvo", "deleteItem");
  }
  getItemIdentity(): Promise<MalvoIdentity> {
    throw new NotImplementedError("malvo", "getItemIdentity");
  }
  listAccounts(): Promise<MalvoAccount[]> {
    throw new NotImplementedError("malvo", "listAccounts");
  }
  listTransactions(): Promise<MalvoPage<MalvoTransaction>> {
    throw new NotImplementedError("malvo", "listTransactions");
  }
  verifyWebhookSignature(): boolean {
    throw new NotImplementedError("malvo", "verifyWebhookSignature");
  }
}
