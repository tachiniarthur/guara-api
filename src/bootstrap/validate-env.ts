import { InvalidEnvError, loadEnv } from "@/config";

/**
 * Valida o `.env` antes de criar a aplicação. Se faltar algo obrigatório, mostra a lista
 * e encerra o processo com código 1, sem subir HTTP nem worker.
 */
export function validateEnvOrExit(): void {
  try {
    loadEnv();
  } catch (error) {
    if (error instanceof InvalidEnvError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}
