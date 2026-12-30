const LOCAL_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** O endereço é desta máquina (a stack local do Supabase CLI e do Docker). */
export const isLocalUrl = (url: string): boolean => LOCAL_HOSTS.has(new URL(url).hostname);
