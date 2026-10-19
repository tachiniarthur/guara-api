import { Injectable } from "@nestjs/common";
import { NotImplementedError } from "../not-implemented.error";

/** Expo Push Notifications. */

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export type PushTicket =
  { status: "ok"; id: string } | { status: "error"; message: string; details?: unknown };

export type PushReceipt =
  { status: "ok" } | { status: "error"; message: string; details?: unknown };

export abstract class PushClient {
  abstract send(messages: PushMessage[]): Promise<PushTicket[]>;
  abstract getReceipts(ticketIds: string[]): Promise<Record<string, PushReceipt>>;
}

@Injectable()
export class NotImplementedPushClient implements PushClient {
  send(): Promise<PushTicket[]> {
    throw new NotImplementedError("expo-push", "send");
  }
  getReceipts(): Promise<Record<string, PushReceipt>> {
    throw new NotImplementedError("expo-push", "getReceipts");
  }
}
