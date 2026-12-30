import type { LoggerOptions } from "pino";
import { REDACT_PATHS, REDACTED, redactDeep, safeErrorMessage } from "./redact";

export interface PinoOptionsInput {
  level: string;
  pretty: boolean;
}

/** Opções do pino compartilhadas por HTTP e worker (e pelos testes de redação). */
export function buildPinoOptions({ level, pretty }: PinoOptionsInput): LoggerOptions {
  return {
    level,
    redact: { paths: REDACT_PATHS, censor: REDACTED },
    formatters: {
      log: (object) => redactDeep(object) as Record<string, unknown>,
    },
    hooks: {
      // Sem texto, o pino usaria a mensagem original do erro, que não passa pela redação.
      logMethod(args, method) {
        const [first, message] = args as [unknown, unknown?];
        const error = first instanceof Error ? first : (first as { err?: unknown } | null)?.err;
        if (message !== undefined || !(error instanceof Error)) return method.apply(this, args);
        method.apply(this, [first as object, safeErrorMessage(error)]);
      },
    },
    transport: pretty
      ? { target: "pino-pretty", options: { singleLine: true, translateTime: "SYS:HH:MM:ss.l" } }
      : undefined,
  };
}
