import { Injectable } from "@nestjs/common";
import type { Env } from "./env.schema";

/** Acesso tipado às variáveis já validadas. Injete este service em vez de ler `process.env`. */
@Injectable()
export class AppConfig {
  constructor(private readonly env: Env) {}

  get<K extends keyof Env>(key: K): Env[K] {
    return this.env[key];
  }

  get isProduction(): boolean {
    return this.env.NODE_ENV === "production";
  }
}
