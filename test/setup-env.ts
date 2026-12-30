/**
 * Os e2e rodam contra a stack local (Supabase CLI + Redis do docker-compose), com o `.env`
 * da raiz. Só o verificador de JWT é trocado por um par de chaves gerado no teste.
 */
import { resolve } from "node:path";
import { applyDotenvFile, isLocalUrl } from "@/config";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = process.env.E2E_LOG_LEVEL ?? "warn";
applyDotenvFile(resolve(__dirname, "..", ".env"));
// Os testes apagam taxas e mexem em contas que não criaram: nunca num banco que não seja o local.
for (const key of ["DATABASE_URL", "DATABASE_SERVICE_URL", "REDIS_URL", "SUPABASE_URL"]) {
  const url = process.env[key];
  if (url && !isLocalUrl(url)) throw new Error(`os e2e só rodam na stack local: confira ${key}`);
}
// Nenhum job recorrente nos testes: cada spec enfileira o que precisa.
process.env.SCHEDULER_ENABLED = "false";
