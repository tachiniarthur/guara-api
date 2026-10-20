/**
 * Os e2e rodam contra a stack local (Supabase CLI + Redis do docker-compose), com o `.env`
 * da raiz. Só o verificador de JWT é trocado por um par de chaves gerado no teste.
 */
import { resolve } from "node:path";
import { applyDotenvFile } from "@/config";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = process.env.E2E_LOG_LEVEL ?? "warn";
applyDotenvFile(resolve(__dirname, "..", ".env"));
// Nenhum job recorrente nos testes: cada spec enfileira o que precisa.
process.env.SCHEDULER_ENABLED = "false";
