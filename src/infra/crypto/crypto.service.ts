import { Injectable } from "@nestjs/common";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { AppConfig } from "@/config";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const IV_BYTES = 12; // recomendado para GCM
const TAG_BYTES = 16;

export class DecryptionError extends Error {
  constructor() {
    super("não foi possível decifrar o valor");
    this.name = "DecryptionError";
  }
}

/**
 * Cifra AES-256-GCM para segredos guardados no banco (tokens do Open Finance).
 *
 * Formato: `v1.<iv>.<tag>.<ciphertext>` em base64url. O IV é aleatório a cada chamada e a tag
 * de autenticação garante que um valor adulterado não decifra. O `aad` opcional amarra o texto
 * cifrado a um contexto (ex.: `connection:<id>`), impedindo copiar o token de uma linha para outra.
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor(config: AppConfig) {
    this.key = CryptoService.parseKey(config.get("ENCRYPTION_KEY"));
  }

  static parseKey(base64: string): Buffer {
    const key = Buffer.from(base64, "base64");
    if (key.length !== 32) {
      throw new Error("ENCRYPTION_KEY precisa ter 32 bytes em base64");
    }
    return key;
  }

  encrypt(plaintext: string, aad?: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.key, iv, { authTagLength: TAG_BYTES });
    if (aad) cipher.setAAD(Buffer.from(aad, "utf8"));
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [VERSION, iv, tag, ciphertext]
      .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
      .join(".");
  }

  /**
   * Índice cego: HMAC-SHA256 do valor com uma subchave própria de cada `context`. Serve para
   * achar ou garantir a unicidade de um dado cifrado (ex.: o CPF) sem guardá-lo em claro: o mesmo
   * valor dá sempre o mesmo hash, mas ele não volta ao valor sem a chave.
   */
  blindIndex(value: string, context: string): string {
    const subkey = createHmac("sha256", this.key).update(`blind-index:${context}`).digest();
    return createHmac("sha256", subkey).update(value, "utf8").digest("hex");
  }

  decrypt(payload: string, aad?: string): string {
    const [version, iv, tag, ciphertext, ...rest] = payload.split(".");
    if (version !== VERSION || !iv || !tag || ciphertext === undefined || rest.length > 0) {
      throw new DecryptionError();
    }
    try {
      const decipher = createDecipheriv(ALGORITHM, this.key, Buffer.from(iv, "base64url"), {
        authTagLength: TAG_BYTES,
      });
      if (aad) decipher.setAAD(Buffer.from(aad, "utf8"));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      throw new DecryptionError();
    }
  }
}
