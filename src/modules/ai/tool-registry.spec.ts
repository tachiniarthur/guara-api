import { z } from "zod";
import type { AiTool } from "./ai-tool";
import { ToolRegistry, ToolRegistryError } from "./tool-registry";

const echoTool: AiTool<z.ZodObject<{ text: z.ZodString }>, { userId: string; text: string }> = {
  name: "echo_text",
  label: "o eco",
  description: "Devolve o texto recebido",
  inputSchema: z.object({ text: z.string().min(1) }),
  execute: (ctx, input) => Promise.resolve({ userId: ctx.userId, text: input.text }),
};

describe("ToolRegistry", () => {
  it("registra, lista e gera definições com JSON Schema", () => {
    const registry = new ToolRegistry();
    registry.register(echoTool);
    expect(registry.list().map((tool) => tool.name)).toEqual(["echo_text"]);
    const [definition] = registry.definitions();
    expect(definition).toEqual({
      name: "echo_text",
      description: "Devolve o texto recebido",
      input_schema: {
        type: "object",
        properties: { text: { type: "string", minLength: 1 } },
        required: ["text"],
      },
    });
  });

  it("diz em português o que cada tool consulta, também para uma que saiu do registro", () => {
    const registry = new ToolRegistry();
    registry.register(echoTool);
    expect(registry.labelOf("echo_text")).toBe("o eco");
    expect(registry.labelOf("removed_tool")).toBe("seus dados");
  });

  it("definições por nome, sempre em ordem alfabética (prefixo estável para o cache)", () => {
    const registry = new ToolRegistry();
    registry.register({ ...echoTool, name: "zeta_tool" });
    registry.register(echoTool);
    registry.register({ ...echoTool, name: "alpha_tool" });
    expect(registry.definitions(["zeta_tool", "echo_text"]).map((tool) => tool.name)).toEqual([
      "echo_text",
      "zeta_tool",
    ]);
    expect(() => registry.definitions(["nao_existe"])).toThrow(ToolRegistryError);
  });

  it("executa validando a entrada e usando o userId do contexto", async () => {
    const registry = new ToolRegistry();
    registry.register(echoTool);
    await expect(registry.execute("echo_text", { userId: "u1" }, { text: "oi" })).resolves.toEqual({
      userId: "u1",
      text: "oi",
    });
  });

  it("não deixa a entrada do modelo trocar o userId", async () => {
    const registry = new ToolRegistry();
    registry.register(echoTool);
    const result = await registry.execute(
      "echo_text",
      { userId: "u1" },
      { text: "oi", userId: "u2" },
    );
    expect(result).toEqual({ userId: "u1", text: "oi" });
  });

  it("rejeita entrada inválida", async () => {
    const registry = new ToolRegistry();
    registry.register(echoTool);
    await expect(
      registry.execute("echo_text", { userId: "u1" }, { text: "" }),
    ).rejects.toBeInstanceOf(z.ZodError);
  });

  it("rejeita nome inválido, duplicado ou desconhecido", async () => {
    const registry = new ToolRegistry();
    registry.register(echoTool);
    expect(() => registry.register(echoTool as AiTool)).toThrow(ToolRegistryError);
    expect(() => registry.register({ ...echoTool, name: "Echo Text" })).toThrow(ToolRegistryError);
    await expect(registry.execute("nao_existe", { userId: "u1" }, {})).rejects.toBeInstanceOf(
      ToolRegistryError,
    );
  });
});
