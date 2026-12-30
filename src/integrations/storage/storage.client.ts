import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { chunk } from "@/shared/collections";
import { type FetchFn, HTTP_FETCH, fetchUpstream, upstreamStatusError } from "../http";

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
  /** Nomes das "pastas" da raiz do bucket (só existem enquanto têm algum objeto). */
  abstract listFolders(bucket: string): Promise<string[]>;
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
    const response = await this.send(`/object/authenticated/${bucket}/${encodePath(path)}`, {
      method: "GET",
    });
    if (response.ok) return Buffer.from(await response.arrayBuffer());
    if (await isMissingObject(response)) return null;
    throw upstreamStatusError(SERVICE, response.status);
  }

  async remove(bucket: string, paths: string[]): Promise<void> {
    for (const prefixes of chunk(paths, REMOVE_CHUNK)) {
      await this.request(`/object/${bucket}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes }),
      });
    }
  }

  async list(bucket: string, prefix: string): Promise<string[]> {
    const folder = prefix.replace(/\/$/, "");
    const entries = await this.entries(bucket, folder);
    return entries.filter((entry) => entry.id !== null).map(({ name }) => `${folder}/${name}`);
  }

  async listFolders(bucket: string): Promise<string[]> {
    const entries = await this.entries(bucket, "");
    return entries.filter((entry) => entry.id === null).map(({ name }) => name);
  }

  /** Um nível do bucket, página por página. `id: null` é subpasta, não objeto. */
  private async entries(
    bucket: string,
    prefix: string,
  ): Promise<Array<{ name: string; id: string | null }>> {
    const entries: Array<{ name: string; id: string | null }> = [];
    for (let offset = 0; ; offset += LIST_PAGE) {
      const response = await this.request(`/object/list/${bucket}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefix, limit: LIST_PAGE, offset }),
      });
      const page = (await response.json()) as typeof entries;
      entries.push(...page);
      if (page.length < LIST_PAGE) return entries;
    }
  }

  /** Chamada que precisa dar certo. */
  private async request(path: string, init: RequestInit): Promise<Response> {
    const response = await this.send(path, init);
    if (!response.ok) throw upstreamStatusError(SERVICE, response.status);
    return response;
  }

  private send(path: string, init: RequestInit): Promise<Response> {
    return fetchUpstream(this.fetchFn, SERVICE, `${this.baseUrl}${path}`, {
      method: init.method,
      headers: { ...this.headers, ...(init.headers as Record<string, string> | undefined) },
      body: init.body,
      timeoutMs: TIMEOUT_MS,
    });
  }
}

/**
 * O Storage responde 400 com `statusCode: "404"` no corpo para objeto que não existe. Os outros
 * 400 (bucket ou chave errados) são falha de configuração e não podem parecer "sem arquivo".
 */
async function isMissingObject(response: Response): Promise<boolean> {
  if (response.status === 404) return true;
  if (response.status !== 400) return false;
  const body = (await response.json().catch(() => null)) as { statusCode?: unknown } | null;
  return String(body?.statusCode) === "404";
}
