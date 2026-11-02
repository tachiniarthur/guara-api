import { randomBytes } from "node:crypto";
import type { AppConfig } from "@/config";
import { CryptoService, DecryptionError } from "./crypto.service";

function serviceWith(key = randomBytes(32).toString("base64")) {
  return new CryptoService({ get: () => key } as unknown as AppConfig);
}

describe("CryptoService", () => {
  const crypto = serviceWith();

  it("cifra e decifra (ida e volta)", () => {
    const token = "of-access-token-çãé-🔒";
    const encrypted = crypto.encrypt(token);
    expect(encrypted).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(encrypted).not.toContain(token);
    expect(crypto.decrypt(encrypted)).toBe(token);
  });

  it("aceita string vazia", () => {
    expect(crypto.decrypt(crypto.encrypt(""))).toBe("");
  });

  it("gera IV diferente a cada chamada", () => {
    expect(crypto.encrypt("mesmo valor")).not.toBe(crypto.encrypt("mesmo valor"));
  });

  it("detecta adulteração do texto cifrado", () => {
    const [version, iv, tag, ciphertext] = crypto.encrypt("segredo").split(".");
    const flipped = Buffer.from(ciphertext!, "base64url");
    flipped[0] = flipped[0]! ^ 0xff;
    expect(() =>
      crypto.decrypt([version, iv, tag, flipped.toString("base64url")].join(".")),
    ).toThrow(DecryptionError);
  });

  it("não decifra com outra chave", () => {
    const encrypted = crypto.encrypt("segredo");
    expect(() => serviceWith().decrypt(encrypted)).toThrow(DecryptionError);
  });

  it("amarra o valor ao contexto (aad)", () => {
    const encrypted = crypto.encrypt("segredo", "connection:1");
    expect(crypto.decrypt(encrypted, "connection:1")).toBe("segredo");
    expect(() => crypto.decrypt(encrypted, "connection:2")).toThrow(DecryptionError);
    expect(() => crypto.decrypt(encrypted)).toThrow(DecryptionError);
  });

  it.each(["", "v1.a.b", "v2.a.b.c", "v1.a.b.c.d", "texto puro"])("rejeita formato %p", (value) => {
    expect(() => crypto.decrypt(value)).toThrow(DecryptionError);
  });

  it("índice cego: estável, por contexto e por chave", () => {
    const hash = crypto.blindIndex("52998224725", "cpf");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(crypto.blindIndex("52998224725", "cpf")).toBe(hash);
    expect(crypto.blindIndex("52998224726", "cpf")).not.toBe(hash);
    expect(crypto.blindIndex("52998224725", "outro")).not.toBe(hash);
    expect(serviceWith().blindIndex("52998224725", "cpf")).not.toBe(hash);
  });

  it("rejeita chave com tamanho errado", () => {
    expect(() => serviceWith(randomBytes(16).toString("base64"))).toThrow(/32 bytes/);
  });
});
