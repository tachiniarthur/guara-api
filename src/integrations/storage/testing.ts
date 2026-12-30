import { StorageClient } from "./storage.client";

/** Storage em memória para os testes (nunca o real). Fora do build, como o `FakeAnthropicClient`. */
export class InMemoryStorageClient extends StorageClient {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();

  upload(bucket: string, path: string, body: Buffer, contentType: string): Promise<void> {
    this.objects.set(`${bucket}/${path}`, { body: Buffer.from(body), contentType });
    return Promise.resolve();
  }

  download(bucket: string, path: string): Promise<Buffer | null> {
    return Promise.resolve(this.objects.get(`${bucket}/${path}`)?.body ?? null);
  }

  remove(bucket: string, paths: string[]): Promise<void> {
    for (const path of paths) this.objects.delete(`${bucket}/${path}`);
    return Promise.resolve();
  }

  list(bucket: string, prefix: string): Promise<string[]> {
    const folder = `${bucket}/${prefix.replace(/\/$/, "")}/`;
    return Promise.resolve(
      [...this.objects.keys()]
        .filter((key) => key.startsWith(folder) && !key.slice(folder.length).includes("/"))
        .map((key) => key.slice(bucket.length + 1)),
    );
  }

  listFolders(bucket: string): Promise<string[]> {
    const nested = this.paths(bucket).filter((path) => path.includes("/"));
    return Promise.resolve([...new Set(nested.map((path) => path.split("/")[0]!))]);
  }

  /** Caminhos guardados no bucket (para conferir no teste). */
  paths(bucket: string): string[] {
    return [...this.objects.keys()]
      .filter((key) => key.startsWith(`${bucket}/`))
      .map((key) => key.slice(bucket.length + 1));
  }
}
