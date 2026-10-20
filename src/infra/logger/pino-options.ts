import type { LoggerOptions } from "pino";
import { REDACT_PATHS, REDACTED, redactDeep } from "./redact";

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
    transport: pretty
      ? { target: "pino-pretty", options: { singleLine: true, translateTime: "SYS:HH:MM:ss.l" } }
      : undefined,
  };
}
