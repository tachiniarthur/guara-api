import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { type FetchFn, HTTP_FETCH, UpstreamError, kindOf } from "../http";

/**
 * Supabase Storage pela API REST (https://supabase.com/docs/reference/self-hosting-storage,
 * conferido em 2026-10-26), sempre com a service role: os buckets são privados e só a API os
 * acessa. Os fronts nunca recebem a URL do arquivo; o download passa pela API.
 */
export abstract class StorageClient {
  /** Grava (ou substitui) o objeto. */
  abstract upload(bucket: string, path: string, body: Buffer, contentType: string): Promise<void>;
  /** Conteúdo do objeto; `null` se não existe. */
  abstract download(bucket: string, path: string): Promise<Buffer | null>;
  /** Apaga os objetos; caminho que não existe é ignorado. */
  abstract remove(bucket: string, paths: string[]): Promise<void>;
  /** Caminhos completos dos objetos dentro da "pasta" `prefix` (um nível). */
  abstract list(bucket: string, prefix: string): Promise<string[]>;
}

const SERVICE = "supabase-storage";
const LIST_PAGE = 1_000;
const REMOVE_CHUNK = 1_000;
const TIMEOUT_MS = 30_000;

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

@Injectable()
export class SupabaseStorageClient extends StorageClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(
    config: AppConfig,
    @Inject(HTTP_FETCH) private readonly fetchFn: FetchFn,
  ) {
    super();
    this.baseUrl = `${config.get("SUPABASE_URL").replace(/\/$/, "")}/storage/v1`;
    const key = config.get("SUPABASE_SERVICE_ROLE_KEY");
    this.headers = { Authorization: `Bearer ${key}`, apikey: key };
  }

  async upload(bucket: string, path: string, body: Buffer, contentType: string): Promise<void> {
    await this.request(`/object/${bucket}/${encodePath(path)}`, {
      method: "POST",
      headers: { "Content-Type": contentType, "x-upsert": "true" },
      body: new Uint8Array(body),
    });
  }

  async download(bucket: string, path: string): Promise<Buffer | null> {
    const response = await this.request(
      `/object/authenticated/${bucket}/${encodePath(path)}`,
      { method: "GET" },
      // O Storage responde 400 (com `statusCode: "404"` no corpo) para objeto que não existe.
      [400, 404],
    );
    if (!response) return null;
    return Buffer.from(await response.arrayBuffer());
  }

  async remove(bucket: string, paths: string[]): Promise<void> {
    for (let i = 0; i < paths.length; i += REMOVE_CHUNK) {
      await this.request(`/object/${bucket}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: paths.slice(i, i + REMOVE_CHUNK) }),
      });
    }
  }

  async list(bucket: string, prefix: string): Promise<string[]> {
    const folder = prefix.replace(/\/$/, "");
    const paths: string[] = [];
    for (let offset = 0; ; offset += LIST_PAGE) {
      const response = await this.request(`/object/list/${bucket}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefix: folder, limit: LIST_PAGE, offset }),
      });
      const items = (await response!.json()) as Array<{ name: string; id: string | null }>;
      // `id: null` é subpasta, não objeto.
      for (const item of items) if (item.id !== null) paths.push(`${folder}/${item.name}`);
      if (items.length < LIST_PAGE) return paths;
    }
  }

  /** Faz a chamada; status em `missing` devolve `null` (objeto não existe). */
  private async request(
    path: string,
    init: { method: string; headers?: Record<string, string>; body?: RequestInit["body"] },
    missing: number[] = [],
  ): Promise<Response | null> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method: init.method,
        headers: { ...this.headers, ...init.headers },
        body: init.body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new UpstreamError(
        SERVICE,
        "unavailable",
        null,
        `falha de rede (${(error as Error).name})`,
      );
    }
    if (missing.includes(response.status)) return null;
    if (!response.ok) {
      throw new UpstreamError(
        SERVICE,
        kindOf(response.status),
        response.status,
        `HTTP ${response.status}`,
      );
    }
    return response;
  }
}
