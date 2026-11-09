import type { Database, Tx } from "@/infra/database";
import type { LayoutsRepository } from "./layouts.repository";
import { LayoutsService } from "./layouts.service";

const TX = {} as Tx;
const AT = new Date("2026-11-09T12:00:00Z");

function setup(stored: unknown) {
  const database = { withUser: jest.fn((_u: string, fn: (tx: Tx) => unknown) => fn(TX)) };
  const repository = {
    find: jest.fn(() =>
      Promise.resolve(
        stored === undefined
          ? null
          : {
              userId: "u",
              screen: "home",
              version: 3,
              blocks: stored,
              createdAt: AT,
              updatedAt: AT,
            },
      ),
    ),
  };
  return new LayoutsService(
    database as unknown as Database,
    repository as unknown as LayoutsRepository,
  );
}

describe("LayoutsService.get", () => {
  it("sem linha: null (padrão do app)", async () => {
    await expect(setup(undefined).get("u", "home")).resolves.toEqual({
      screen: "home",
      version: null,
      blocks: null,
      updatedAt: null,
    });
  });

  it("linha válida: blocos na ordem salva", async () => {
    const blocks = [{ id: "metas", size: "m", hidden: true, compact: false }];
    await expect(setup(blocks).get("u", "home")).resolves.toEqual({
      screen: "home",
      version: 3,
      blocks,
      updatedAt: AT.toISOString(),
    });
  });

  it("linha fora do formato (versão antiga): volta ao padrão em vez de quebrar a tela", async () => {
    await expect(setup([{ id: "metas", width: 6 }]).get("u", "home")).resolves.toMatchObject({
      version: null,
      blocks: null,
    });
  });
});
